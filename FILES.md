# FILES.md

The module map, one line per file, stating what it owns. Split out of
[`CLAUDE.md`](CLAUDE.md), which is still the source of truth — it and the
subsystem contracts under [`docs/`](docs/) that it points to carry the rules
these modules obey; this file is for finding your way to the right one.

```
server/               # The authoritative match server. Node, no Babylon (the
  index.ts            #   gate below holds it), no rendering and no canvas —
                      #   see server/README.md.
                      #   Process entry: /health, /matches, the ws listener and
                      #   the match registry — which IS the lobby, because
                      #   matches live in this process. Routes a join (named,
                      #   create, or wherever there is room) over the socket's
                      #   PeerTransport (`wsTransport`, which tokens Match's
                      #   pings), caps how many matches exist, and holds the
                      #   pong deadline every socket in the process is swept
                      #   against. Owns no game rules
  Match.ts            #   One match: fixed-step loop, snapshots, the gates on
                      #   what a client may claim, round rotation. Its clock
                      #   free-runs on the server or is an OWNER's (`owned`:
                      #   advance/hold/begin/close, its map's own roster,
                      #   seatless WATCHERS (`watch`), no vote, no rotation,
                      #   no idle retire; `timing` and `hear` for the owner's
                      #   profiler and fight fold). The welcome names the
                      #   table's block width (`perTeam`). The core's
                      #   HOST: VALIDATES each message, then hands what it
                      #   accepted to `SimCore.submit` as a SimCommand; drains
                      #   the event ring after every call and `relay`s it onto
                      #   the wire. Holds no rule (pouches, seat policy, spawn)
                      #   and no transport: a peer is a PeerTransport
  localMatch.ts       #   A match the PAGE hosts (X2.5c C3): one owned Match
                      #   at a time, the owner's calls (open, begin, advance,
                      #   hold, settle, markFight, fight, close) answered in
                      #   order off one port, each person admitted — or a
                      #   watcher let in, on the owner's `connect` — off a port
                      #   of their own (`portPeer`, which answers Match's ping
                      #   itself) after a join read as index.ts reads one.
                      #   Folds the bench's FightHash off `hear`. Runs in a
                      #   Worker, on a MessageChannel in the page (reached by
                      #   src/net/matchHost.ts's one dynamic import), or in
                      #   corecheck. Its reach may import no Node — gated
  localMatchWorker.ts #   The Worker it runs in: `serveLocalMatch(self)`.
                      #   The page reaches it only as a Worker URL, which
                      #   src/net/matchHost.ts names
  claimGates.ts       #   HOW a claimed round is gated — the RateGate bucket,
                      #   the look vector, the cone, the origin slip and the
                      #   one zero-length threshold. Match's five claim arms
                      #   all call it; the SIZE of each gate stays in Match
  Roster.ts           #   The slot table (48 on the server, the map's own on
                      #   an owned match), 16 seats, team balance, human<->bot
                      #   handover
  MapVote.ts          #   The ballot for the next map: the candidates, the
                      #   per-slot tally, the tie-break. Its first candidate is
                      #   what the rotation would have picked, which is also
                      #   what an empty ballot and a tie resolve to. Owns no
                      #   transport and no timer
  world.ts            #   LOADS a map's world for the authority — the collider
                      #   bake and the floor, the two lazy imports — and hands
                      #   them to src/sim's buildSimWorld. Nothing else
  wire.ts             #   Is a client message shaped like what it claims to be?
                      #   The one door a frame becomes a ClientMessage through,
                      #   so no handler past it re-checks a field
  validate.ts         #   Is a reported step physically possible? speed, ground,
                      #   solid — and nothing else. `validateDrive` beside it is
                      #   the same question for a HULL: the tank's speed bound,
                      #   and neither of the other two (see its header)
  simulate.ts         #   `npm run simulate`: a whole round, headless, no clients
                      #   — and the instrument for the TICK, which is the only
                      #   budget this process has. Times every step, files them
                      #   by bots in contact, and names the spikes. Takes a
                      #   round SEED (4th argument) and prints `fight`, a hash
                      #   of the kill list the same seed must reproduce —
                      #   folded off the core's drained events, as is
                      #   `--events`, the ordered list; `--phases` the core's
                      #   own timing
  parity.ts           #   Fingerprint dump for `npm run parity`
  corecheck.ts        #   `npm run corecheck`: the project's one test. Drives
                      #   SimCore with a scripted person and no Game, asserts
                      #   the scoring and person rules off its drained events
                      #   (victim-keyed kill awards, capture, hull cases,
                      #   leash, respawn clock, seat/evict, determinism,
                      #   structuredClone), then runs the same script through
                      #   a real Match behind a fake transport and requires the
                      #   identical award/death list — the trusted door
                      #   (`submit`) and the validated one agreeing — plus the
                      #   `hostHoldsRespawn` deploy and the reported hull. Then
                      #   an owned Match and the local transport (greyfen/
                      #   owned, /local: the bench's hash, a person's join, a
                      #   held deploy, a hold) and a WATCHER (greyfen/watch)
                      #   (`drive`/`gun` pose the core's copy; the shell leaves
                      #   the reported muzzle), and `sarab/crash`: a person's
                      #   helicopter charged off its reports — every step, at
                      #   INPUT_HZ with clock jitter, through Match — against
                      #   the bot path's own charge on the same flights; and
                      #   the X2.5a review's `sarab/leash` (a seated flier is
                      #   leashed), `sarab/clock` (a peer's stamps bounded by
                      #   their arrivals) and `sarab/break` (a correction
                      #   rebases the crash series, a touchdown still pays);
                      #   and `greyfen/owned` (X2.5c C2): the bench's round on
                      #   a bare core (built as the offline page built one
                      #   until X2.5c) and through an owned Match at two
                      #   cadences is one stream and the bench's FightHash,
                      #   plus the owned lifecycle; and `greyfen/local` (C3):
                      #   the same round through the LOCAL TRANSPORT — the
                      #   owner channel's fight hash, then a person through
                      #   the page's real Connection over a port. Exits
                      #   non-zero on a fail
scripts/                      # Node tooling, run by hand or by `npm run build`,
                              #   never shipped. Plain .mjs outside both
                              #   tsconfigs. The game's own code is reached
                              #   through Vite (a dev server, a browser, or
                              #   ssrLoadModule), except the few .ts files
                              #   imported by name under Node's type stripping
                              #   (roadPaths.ts, roads.ts, rng.ts, src/math/),
                              #   which
                              #   therefore hold only erasable syntax. Each
                              #   header carries its argument, and package.json
                              #   says which npm script runs which file
  check-collision.mjs         # BUILD GATE, first: refuses a map whose
                              #   collision bake is older than its layout and
                              #   heights (collision-hash.mjs's hash), the
                              #   DEV-only maps included
  check-maps.mjs              # BUILD GATE (`npm run maps:check`): re-runs
                              #   every shipped map's generator with `--out`
                              #   into scratch, every map in MAPS at once, and
                              #   refuses a layout.ts or heights.ts that
                              #   differs from the committed file by one byte
                              #   (line endings aside), naming the map, the
                              #   file and the first line. A map is authored in
                              #   its generator only (BABYLON_EXIT.md X5.3), so
                              #   a new map owes one, or the build fails
  check-webgpu-globals.mjs    # BUILD GATE: refuses a WebGPU global (`GPU` and
                              #   a capital) READ at a module's top level under
                              #   src/ and main.ts, which throws before main.ts'
                              #   WebGPU gate runs. TypeScript's parser alone;
                              #   function bodies and instance fields exempt
  check-babylon-free.mjs      # BUILD GATE: refuses any import of
                              #   @babylonjs/core ANYWHERE in the tree (src/,
                              #   server/, main.ts, scripts/, plans/,
                              #   .claude/skills/, the Vite configs: an
                              #   import or export, a type included, an
                              #   import()/require()/ssrLoadModule() of it as a
                              #   literal, a path into its node_modules) —
                              #   the package is not a dependency since X6.1i,
                              #   when this replaced check-deep-imports.mjs
                              #   and the server build's no-babylon plugin.
                              #   Walks too: any VALUE import path to it from
                              #   src/, server/, main.ts or a simulation module
                              #   (its SIMULATIONS list, unchanged, which a new
                              #   simulation joins), printing the chain; and
                              #   any path to Node (`node:*`, `ws`, a
                              #   built-in) from the local match's two
                              #   entries, which run in a browser. Paths on
                              #   the command line walk from those instead.
                              #   @babylonjs/havok is not refused
  babylon-census.mjs          # X6.1a's CENSUS of what is left of
                              #   @babylonjs/core: every import of it under
                              #   src/, server/, main.ts, scripts/,
                              #   .claude/skills/ and plans/ by name, file and
                              #   kind (value or type), every
                              #   ssrLoadModule of it, every page-side load of
                              #   its chunk, and dist/'s every file raw and
                              #   gzipped. `--against` fails if anything grew.
                              #   Not a gate; each X6.1 sub-step recorded it,
                              #   and since X6.1i it reads 0
  check-audio.mjs             # BUILD GATE: audio/ stale against its masters,
                              #   over its mono-seconds budget, an encoded file
                              #   samples.ts does not load (or a url it loads
                              #   with no row), a missing output, or a doc's
                              #   count of the sounds disagreeing with the
                              #   manifest. Needs no ffmpeg
  check-proving.mjs           # BUILD GATE, last: greps dist/ and dist-server/
                              #   for the four proving-ground sentinels, so the
                              #   DEV-only map provably did not ship. Never
                              #   scans dist-server-dev/, where it belongs
  collision-hash.mjs          # The map table (MAPS, and DEV_MAPS kept apart)
                              #   and the source hash, shared by the bake and
                              #   its check so the two cannot hash different
                              #   files. A new map adds its row here
  bake-collision.mjs          # `npm run collision [-- <map>]`: builds each map
                              #   in a real Chromium against the dev server and
                              #   writes src/world/<map>/collision.ts — the
                              #   boxes the authority rebuilds its world from,
                              #   stamped with the hash the gate checks
  check-world-parity.mjs      # `npm run parity`: the world the server rebuilds
                              #   from the bake against the one a browser
                              #   builds, compared by NAV GRAPH
                              #   (world/fingerprint.ts) rather than by box. The
                              #   DEV-only maps cost a second, dev-mode server
                              #   build
  capture-map-shots.mjs       # `npm run shots`: photographs each map from its
                              #   ui/mapShots.ts vantage into shots/<id>.avif,
                              #   the menu's backdrop — no HUD, no bodies, the
                              #   lamps lit, the page READY. HEADED, and needs
                              #   a real GPU
  dev-server.mjs              # Starts a Vite dev server for the browser-driven
                              #   scripts (and plans/webgpu-ref/) and reliably
                              #   stops it: node on vite.js, never npx or the
                              #   .bin shim, which orphan the server
  browser.mjs                 # launchClient — the Chromium those scripts
                              #   drive, and the two WebGPU facts a bare launch
                              #   gets wrong (the flag, and the full binary
                              #   rather than the headless shell). A script
                              #   timing out on window.__celshock is read here
                              #   first
  kit-hash.mjs                # `npm run kit:hash`: fingerprints every kit
                              #   builder over every placement, and every
                              #   scatter prop over fixed seeds and foliage
                              #   rungs, with NO Babylon (X6.1a: plain named
                              #   materials; no scene, X6.1d) — the
                              #   DRAWING (the PARTS the merge is handed, a prop
                              #   flattened, each hashed as what it IS: its
                              #   arrays whole as exact doubles, its transform,
                              #   material name and metadata; a math value by
                              #   kind and value, whichever library made it)
                              #   and the COLLIDERS hashed apart, so a refactor
                              #   proves it moved nothing. Fails outright if a
                              #   scatter kind's replay (props/sharedDraws.ts)
                              #   takes a different count from its builder.
                              #   `--feet` measures the
                              #   kinds against lib/footprints.mjs. `--models`
                              #   does the rest: weapons in every finish, the
                              #   viewmodel in every sight, the player, the
                              #   projectiles, the hulls, the soldiers and the
                              #   capture rings, every surface and joint and
                              #   every vertex as exact doubles, a surface's
                              #   box off boundsOf, with order-only changes
                              #   reported apart. Not a gate
  find-zfights.mjs            # `npm run zfight`: draws every map from seeded eye
                              #   positions a player can reach, nudges the near
                              #   plane so only depth ROUNDING differs, and names
                              #   the two faces under each pixel that changed
                              #   (tie, far, marks, speckle). Not a gate
  merge-hash.mjs              # `npm run merge:hash`: kit:hash's other half —
                              #   builds every map in a real browser and hashes
                              #   every merged visual (its record; a build
                              #   with no mesh, X6.1g on, mesh: false
                              #   throughout) plus the box lists, so a change to
                              #   how parts are built or merged proves it moved
                              #   nothing (`--editor`, the map editor's build,
                              #   retired with it at X5.3c and refused). Per mesh also its creation rank in the
                              #   scene, updatable positions, vertex alpha and
                              #   frozen matrix, and each visual's PIECE ranges
                              #   and its RECORD's arrays, hashed through the DEV
                              #   sink as they are released (SurfaceSink) and
                              #   checked equal to its mesh's buffers every run,
                              #   and its RECORD's bounds, checked bit for bit
                              #   against its mesh's bounding info every run
                              #   (the off-identity path is bounds-check's). One
                              #   entry a SURFACE: one our renderer draws whole
                              #   has no mesh (X3.7b) and is fingerprinted and
                              #   compared off its record, the run saying how
                              #   many (`mesh: true`/`false`, a flip a
                              #   difference); a build that fails — a surface
                              #   ours cannot hold, thrown in DEV at the
                              #   install — fails the run,
                              #   `--foliage <rung>` asking it of a crown rung;
                              #   the panes, pane groups and the piece table
                              #   (ItemRef); and the collider
                              #   DATA (X5.3a), the whole of a collider since
                              #   X5.3e retired the collider-mesh lists (a
                              #   baseline's are said, not compared):
                              #   boxGroups as indices, each strut group and
                              #   floor block (terrainGeometry) hashed.
                              #   `--profile` prints the build's phases. Same
                              #   machine only. Not a gate
  geometry-check.mjs          # `node scripts/geometry-check.mjs`: builds every
                              #   generator in src/geometry/ over seeded
                              #   options, and runs merge (with and without
                              #   each member's matrix), transform, bake and
                              #   computeNormals — and the three effects' own
                              #   calls (X6.1g: the blast's icospheres, a rubble
                              #   chunk's box, a shard's float32 normals) —
                              #   holding every number BIT for bit to Babylon
                              #   9.28's, RECORDED in tables/ (X6.1i); fails on
                              #   an export no case covers. `--perturb` is its
                              #   negative test. Not a gate
  fit-hands.mjs               # `npm run hands`: closes every hand on what it
                              #   holds, off the models' own triangles, and
                              #   writes src/entities/handFits.ts. `--check` is
                              #   a build gate; `--only a,b`. The jobs are
                              #   lib/handJobs.mjs, the solver lib/handSolve.mjs
  fit-gait.mjs                # `npm run gait`: stands the measured strides in
                              #   tables/gait-strides.json on the soldier's leg
                              #   and writes src/entities/gaitTable.ts. `--check`
                              #   is a build gate; `--print`; `--lab` makes the
                              #   strides again from the public recordings, which
                              #   lib/gaitLab.mjs fetches, reads and averages
  math-check.mjs              # `node scripts/math-check.mjs`: runs every
                              #   method in src/math/ on seeded inputs and
                              #   holds the answers BIT for bit to Babylon
                              #   9.28's, RECORDED in tables/ (X6.1i); fails on
                              #   a member no case covers, which nothing can
                              #   record any more. `--perturb`. Not a gate
  bounds-check.mjs            # `node scripts/bounds-check.mjs`: world/
                              #   worldGeometry.ts' boundsOf against a Babylon
                              #   Mesh's BoundingInfo, BIT for bit, over every
                              #   kit and scatter kind's parts at seeded
                              #   OFF-identity transforms — the arm no round's
                              #   build reaches, merge:hash --editor's until
                              #   the editor went (X5.3c) — and parts.ts'
                              #   worldMatrixOf against TransformNode's
                              #   computeWorldMatrix over those parts and
                              #   seeded parent chains (`--chains`), and both
                              #   over seeded synthetic parts no rework can
                              #   move; Babylon's answers RECORDED in tables/
                              #   (X6.1i), a kind reworked since read STALE.
                              #   `--perturb` is the negative test of both.
                              #   Not a gate
  sweep-check.mjs             # `node scripts/sweep-check.mjs [map...]`: moves
                              #   the player and every hull kind's ellipsoid by
                              #   the production sweep (CollisionField over
                              #   src/world/ellipsoidSweep.ts) from seeded
                              #   starts on every map, and holds every answer
                              #   BIT for bit to Babylon 9.28's
                              #   moveWithCollisions (one mesh per box, its
                              #   float32 start), RECORDED in tables/ (X6.1i);
                              #   a re-laid map reads STALE, and a seeded
                              #   `synthetic` world no map moves runs after
                              #   them. `--tight` forces the re-gathers,
                              #   `--perturb` is its negative test. Its
                              #   `shipped` and `walk` modes, which measured
                              #   against Babylon live, went with the package
                              #   (X6.1i). Not a gate
  loc.mjs                     # `npm run loc`: how big the project is, off `git
                              #   ls-files` — hand-written code split into
                              #   code, comment and blank, apart from the map
                              #   data, the generated bakes and the docs. Not a
                              #   gate
  encode-audio.mjs            # `npm run audio`: cuts and encodes every master
                              #   in audio/manifest.json, writing back the two
                              #   fields check-audio.mjs reads (sourceHash,
                              #   decoded). The cut is the manifest's, never
                              #   the master's. Needs ffmpeg
  measure-audio.mjs           # `npm run audio:measure`: where the numbers in a
                              #   trim come from — envelope, bands, width, sum,
                              #   onset, room, over the CUT — and `--decode`,
                              #   which boots the game and asks whether every
                              #   row decoded. Decides nothing
  ffmpeg.mjs                  # The one place ffmpeg is found and run, and
                              #   MASTER, the rate and depth audio/src/ claims —
                              #   shared by the two audio scripts
  generate-icons.mjs          # `npm run icons`: the PWA icons in public/icons/,
                              #   the HUD's flag hexagon in amber, PNGs encoded
                              #   by hand with zlib. Deterministic
  generate-water-textures.mjs # `npm run textures`: the water's foam mask,
                              #   textures/water-foam.png, seeded through
                              #   world/rng.ts. The normal map is not coming
                              #   back
  generate-proving-ground.mjs # `npm run proving`: the DEV-only proving ground
                              #   (src/world/proving/), ENGINE_UPGRADE.md S0's
                              #   load. `--play`/`--margin` pick the variant.
                              #   Not a level
  generate-hollowmere.mjs     # `npm run hollowmere`: SEEDS the night village's
                              #   layout.ts and heights.ts — the design
                              #   authored, the transcription CHECKED (nothing
                              #   in the water, on a road or on a slope, every
                              #   door onto somewhere). The map's only author:
                              #   a change goes in here, and owes the collision rebake
                              #   of that map and `npm run parity`. `--probe`,
                              #   `--refusals`, `--claims`, `--dry`. Every one
                              #   of the seven takes `--out <dir>` (or
                              #   `--out=<dir>`), writing the two files there
                              #   and nothing in src/ (how check-maps.mjs
                              #   re-runs it); a bare `--out` is refused
  generate-greyfen.mjs        # `npm run greyfen`: the same for the jungle
                              #   valley, plus `--at`/`--point` (the floor over
                              #   a box or at one spot) and `--stands` (how the
                              #   forest fitted)
  generate-coldharbour.mjs    # `npm run coldharbour`: the same for the town on
                              #   the bay. `--probe`, `--refusals`, `--claims`,
                              #   `--dry`
  generate-harrowmead.mjs     # `npm run harrowmead`: the same for the farming
                              #   vale, a road crossing the brook only where it
                              #   fords. `--probe`, `--refusals`, `--claims`
  generate-sarab.mjs          # `npm run sarab`: SEEDS the desert town — dunes,
                              #   the districts flattened, the wadi cut. Its
                              #   header argues why a map is seeded at all
  generate-cinderhaven.mjs    # `npm run cinderhaven`: SEEDS the volcanic
                              #   island, where the FLOOR is the level — five
                              #   passes in order, the waterfront derived from
                              #   where the ground meets the sea. `--probe`,
                              #   `--roads`
  generate-skarnvik.mjs       # `npm run skarnvik`: SEEDS the arctic mining town,
                              #   a ROUGH: a hillside stepped to the ore mill's
                              #   tiers, five flags, stand-in buildings
  generate-kurenai.mjs        # `npm run kurenai`: SEEDS the temple valley,
                              #   240 m. `--probe`, `--plan`, `--refusals`
  lib/babylonTable.mjs        # The four copy checks' recorded answers: the
                              #   table format, a comparison's bit-exact
                              #   encoding, one 64-bit SHA-256 digest per GROUP
                              #   (a case over a block, a kind, a map's body),
                              #   input digests that read a group STALE rather
                              #   than wrong, and the verdict. Never loads
                              #   Babylon
  tables/                     # <check>.json: Babylon 9.28's answers to the
                              #   four copy checks as digests, recorded once
                              #   against the installed package at 28dc7f0
                              #   (X6.1i, the first of its commits); a
                              #   re-record means checking that commit's
                              #   scripts out with the package installed.
                              #   ~85 kB in all
  lib/mapgen.mjs              # What the seven generators share: the seeded
                              #   stream (world/rng.ts's mulberry32), the
                              #   floor's noise, the placement arithmetic, the
                              #   text a layout is written in, and the two
                              #   printers. A helper needing a generator's state
                              #   is a FACTORY; a change owes every map
                              #   regenerated byte-identical
  lib/footprints.mjs          # FOOT, LITTER, DOOR_FACES/FRONTS and stairRun:
                              #   the ground each kit kind takes and its ways
                              #   in, for every generator and the map-layout
                              #   skill. MEASURED off the builder by
                              #   `npm run kit:hash -- --feet`, and an edit
                              #   re-seeds every map it moves
  lib/triangleWorld.mjs       # TriangleWorld: a built map's drawn triangles in
                              #   a grid, and every face a ray meets — what
                              #   find-zfights names a pixel's surfaces with
  lib/frameAdapter.mjs        # The ONE frame adapter (window.__refFrame()):
                              #   every question a browser-driven script asks
                              #   of the page's frame — its draws, readiness,
                              #   camera, device, encoders — answered off
                              #   whichever host the page has, with or
                              #   without a scene; installFrameAdapter, the
                              #   one door, carries REF_NO_SCENE=1 in. Here
                              #   (X6.1a's review) so parity, shots,
                              #   merge:hash and the skills import nothing
                              #   from plans/; harness.mjs re-exports it. It
                              #   READS the game and never re-derives what
                              #   the game computes
plans/webgpu-ref/     # The exit's probes and the reference bank, indexed by
                      #   its own README.md rather than here, bar four:
  drawlog.mjs         # The DRAW LOG (BABYLON_EXIT.md X5.3a): Babylon's
                      #   `_draw`s, group-0 visits, effect compiles and
                      #   scene.meshes by frame class, live, through the
                      #   menu, the card, deploy, the kit and pause lids, a
                      #   life to the death cam, the round-over card and a
                      #   second round (the editor's step retired at X5.3c);
                      #   the VIEWER's lid over
                      #   deploy, the death cam and a life (X5.3b, its own
                      #   class); per-frame count SETS, so it compares with
                      #   itself and a parent (`--against`)
  readers.mjs         # X4.3b's READERS' ORACLE committed (BABYLON_EXIT.md
                      #   X5.4a): a live round RECORDED, then REPLAYED in a
                      #   held deploy — the four render-cache readers as
                      #   float64 bits, every evaluated joint, the submitted
                      #   origins recomputed, every render-id change and its
                      #   site; and `camera`, the camera's matrices, frustum
                      #   planes and gun marker per frame through every state
                      #   (a hull boarded as driver and gunner on a map with
                      #   one, X6.1a, and at render scale 0.75 and after a
                      #   resize, its review; the viewer raised and lowered,
                      #   X6.1f) with the pose pinned; planes READ off the
                      #   game's array, "unproven" without one
  leaks.mjs           # The Babylon-leak probe (X5.4a): pipeline contexts
                      #   released and cached bind groups made after the boot,
                      #   live GPUBuffers (and their MB) and the heap, over
                      #   --rounds rounds (two), a teardown and a map change —
                      #   the proof that deleted webgpuLeaks.ts (X5.4b), after
                      #   a positive control that both hooks count; the
                      #   cache's hook RETIRED with no Babylon on the page
                      #   (X6.1h)
  lost.mjs            # The device destroyed on purpose at the menu, the card,
                      #   deploy and a life, offline or in a server's match
                      #   (--match), once or twice (--twice, --stale), and what
                      #   follows recorded: the reload, the notice, the plate,
                      #   a setting, the rejoin (X5.4a; graded from X5.4i)

index.html          # The head, and NO interface CSS beyond the two things shown
                    #   while there IS no interface: a black background (so a
                    #   dev reload does not flash white) and the boot screen —
                    #   a title screen for the game in the menu's frame, its
                    #   unit and plates COPIED from base.css/overlay.css, on
                    #   the interface's own glows (no picture: the map shots
                    #   are hashed, and a drawn one read as clip art).
main.ts             # Bootstrap. Imports src/ui/base.css FIRST. Awaits the two
                    #   things the game cannot start without — the WebGPU device
                    #   and the Havok WASM — and the page's own match's host
                    #   (`openMatchHost`: a Worker, or the page, never a
                    #   failure), then builds the Game, which takes them all
                    #   as arguments. The device and the canvas's context are
                    #   ASKED FOR and CONFIGURED here as Babylon's WebGPUEngine
                    #   did (X5.4h: no limits, timestamp-query under ?gpu, the
                    #   preferred format, usage 17, premultiplied); the
                    #   frame's clock sampled where the engine's
                    #   _initializeMainAttachments did. Owns the boot screen: names each
                    #   await on its load plate, paints before the constructor,
                    #   fades it on the first drawn frame, or fills plate and
                    #   note with one of the four failures — and puts it back
                    #   up, as "No graphics device", for a device lost twice
                    #   inside the window (deviceLostForGood, handed to Game,
                    #   X5.4i).
vite.config.ts      # The client build, and the three plugins only it can hold:
                    #   the DEV-only write endpoint the F4 mixer saves
                    #   through (WRITABLE, the literal table of files it may
                    #   write — one row, config/mix.ts), the build stamp in index.html (the
                    #   commit, BUILD_COMMIT from CI or else git), and the
                    #   build-only service worker
                    #   substitution (src/pwa/sw.js's PRECACHE, split
                    #   immutable/mutable, into dist/sw.js). Also: never
                    #   inline a sound, optimizeDeps.exclude for Havok, and
                    #   the ES-module format the local match's Worker needs.
                    #   Outside tsconfig's include, so it stays thin
vite.server.config.ts # Builds server/ into dist-server/, for
                    #   `npm run build:server`, `simulate` and `corecheck` — and with
                    #   `--mode development` into dist-server-dev/ with
                    #   import.meta.env.DEV forced true, the only way the
                    #   authority runs the proving ground (`simulate:dev`).
                    #   Its no-babylon plugin went at X6.1i
                    #   (check-babylon-free.mjs holds the whole tree)
licenses/           # Third-party licences the tree's PORTS owe, kept in the
  babylonjs.md      #   repository (the shipped bundle carries none: the
                    #   owner's, X6.1i): Babylon.js 9.28.0's Apache-2.0
                    #   licence and NOTICE, verbatim, which every file
                    #   copying Babylon's code cites in its header — the
                    #   list of ports is the files that cite it
public/             # Copied to dist/ VERBATIM — unhashed URLs named by hand
                    #   (manifest.webmanifest, icons/ from `npm run icons`).
  profile_viewer.html # Where a frame-profiler capture is READ: paste or drop a
                    #   KEEP/SAVE report or a TRACE and get the phase
                    #   attribution, the heap and collector, and a verdict on
                    #   every slow frame. Served from the game's own origin so
                    #   the loop closes on the DEVICE that is slow. One file,
                    #   no imports, no network, never typechecked — the sw.js
                    #   arrangement. It is the SECOND navigable document, so
                    #   its path is in sw.js's DOCS or it becomes the game
                    #   offline. Reads every report version, the fields v38
                    #   retired drawn where a capture has them and left out
                    #   where it does not. docs/profiling.md is the contract
  regions.json      # Which match servers this deployment offers, by host. The
                    #   one file a deployer edits on the box: adding, moving or
                    #   draining a region is not a rebuild. no-cache in nginx
                    #   and exempt in the service worker, for that reason.
                    #   docker-compose.prod.yml bind-mounts the box's own copy
                    #   over this one, which is what makes "on the box" true
src/
  vite-env.d.ts     # `/// <reference types="vite/client" />` and nothing else:
                    #   what types import.meta.env and Vite's asset imports
  config/           # ALL tunable constants (no magic numbers in code).
                    #   One module per subsystem; import `CONFIG` from "…/config"
    index.ts            # Composes CONFIG from the sections. The ONLY importer of
                        #   them. A new tunable goes in a section, not here
    fogWall.ts          # FOG_WALL alone — a constant, not a section, and a
                        #   section reading it from index.ts would be an import
                        #   cycle. The DEFAULT view
                        #   distance now: a map's `fogEnd`, or its
                        #   `bodyDrawDistance`, overrides it, and Game.installMap
                        #   resolves ONE number into the two body gates
                        #   (NetRoster, RagdollSystem)
    conquest.ts         # Flags, capture meter, tickets, bleed
    score.ts            # What a kill, a bonus and a flag are worth on the
                        #   board. Spent by the one core (SimCore), so a value
                        #   here moves the offline round and the authority together
    bots.ts             # Bot AI + the nav grid (bots, nav)
    player.ts           # Movement, crouch, ground probe, vitals
    weapons.ts          # The weapon table, the round, gunfeel (weapons, combat,
                        #   gunfeel). `boltCycle` is the one field here that
                        #   decides a GESTURE rather than a rule; `modes` is
                        #   the fire selector and `modes[0]` is what every
                        #   figure in the table is quoted in
    recoil.ts           # What a shot does to the aim: the per-shot kick, the
                        #   string's envelope and sweep, recovery, stance
    sights.ts           # The optic table — its ORDER is the loadout row, and
                        #   `eyeRelief` has to RISE with magnification or the
                        #   camera's near plane clips the eyepiece open
    viewmodel.ts        # Where the weapon sits in front of the camera
    glass.ts            # Breakable glazing: the sweep's cap, the shard pool,
                        #   the size band a piece is cut to and how far one is
                        #   worth simulating
    grenade.ts          # The throw, bounce, fuse and blast — including the
                        #   eight layers the blast is DRAWN as, quoted for the
                        #   grenade, which every other explosion scales off
    molotov.ts          # The other throwable: the break, the fire it leaves
                        #   (radius, life, burn), how it is drawn, lit and
                        #   heard, and which bots carry one. Thrown on the
                        #   frag's arc and states none of its own
    equipment.ts        # The anti-tank slot: the launcher, the mines, and the
                        #   bots' launcher band. Two numbers per item — what
                        #   the HULL it struck takes, and the blast for
                        #   everything else — because one falloff cannot serve
                        #   a seven-metre vehicle and a one-metre body
    camera.ts           # Look, FOV, view punch, shake
    aimAssist.ts        # Controller aim assist and its three invariants
    input.ts            # Deadzones, curves, haptics — pad and phone alike
                        #   (input, rumble)
    touch.ts            # The on-screen controls: the stick's shape and a fixed
                        #   stick's reach, what a drag does to the aim,
                        #   aim-on-fire's two numbers, the gyro's gain and
                        #   filters, and how long a
                        #   synthesized mouse event is disbelieved after a finger
    audio.ts            # Levels, distances, rolloff for the synthesized mix
    mix.ts              # The mixer, in two tiers that MULTIPLY: ten FAMILY
                        #   faders (MixGroup) and 41 SOUND faders (MixChannel),
                        #   every one 1 — a deviation, never a balance. Plus
                        #   CHANNEL_GROUPS, which is why the two are not a tree:
                        #   a weapon is ONE fader heard under both gun families.
                        #   The one config file a tool rewrites (F4)
    graphics.ts         # Render pipeline knobs + pooled effects (graphics,
                        #   effects)
    hud.ts              # Minimap, damage arcs, the squad's marks and the pause card's refresh
                        #   in a match (minimap, damageIndicator, pauseCard)
    net.ts              # The wire's own numbers: the socket path, the
                        #   interpolation delay and clock window, the reconnect
                        #   backoff, the hit-credit window, the ping bands the
                        #   lobby colours by, and the correction snap
    profiling.ts        # The frame profiler's ring size, hitch threshold and
                        #   probe depths, and the benchmark's lengths and fixed
                        #   step (bench). Nothing here decides anything about
                        #   the game — FrameProfile and BenchScript read it
    lighting.ts         # The dynamic light budget (uniforms, not Babylon lights)
    gi.ts               # The irradiance volume's tiers (grid, rays, budget),
                        #   the fast layer's caps and how the traced light is
                        #   banded back into the cel shader's indirect term
    world.ts            # Map extents, occlusion, water, grass, and how many
                        #   variants a scatter kind is built as (map, ao,
                        #   water, grass, scatter)
    sky.ts              # The sky (sky): the layer of cloud every sky draws, its
                        #   drift, shadow, beams and strokes, and what a moonlit
                        #   night, an eruption and a fair sky do with it
    wind.ts             # The one wind: a shared bearing, and what the grass
                        #   field and the world's foliage each do with it
    teams.ts            # The two sides; index 0 is the player's
    vehicles.ts         # `VehicleSpec` — the SHAPE of one kind — plus the four
                        #   kinds themselves: the TANK, the gun TRUCK, the
                        #   SNOW TRUCK and the HELICOPTER. Each states its hull, drive, suspension,
                        #   guns, camera and engine voice; `gun: null` and
                        #   `flight: null` are the two optional blocks, and are
                        #   what `Vehicle.armed` and `Vehicle.flies` read.
                        #   `climbHeight` decides what a vehicle drives
                        #   over and what stops it (1.25 for the tank, 0.55 for
                        #   the truck), and `resist` is where what each kind of
                        #   damage is worth is written down — a rifle 0.05
                        #   against armour and 0.45 against a soft skin, a
                        #   blast 0.3/0.7, a shell 1 either way. The fleet-wide
                        #   figures (the enter radius, the exit offset, the
                        #   respawn and wreck clocks, the AI crew) sit above
                        #   both
  math/             # The game's own Vector3, Quaternion, Matrix, Color3,
                    #   Color4, Plane and Frustum: Babylon's subset under
                    #   Babylon's names and bit-identical answers
                    #   (BABYLON_EXIT.md X1.1). They import nothing of
                    #   Babylon's and name their .ts imports, so Node loads
                    #   them; the crossing, babylon.ts, went at X6.1f
    index.ts            # The re-exports
    vector.ts           # Vector2, Vector3, Vector4, Quaternion, Matrix, and
                        #   the parameter types that let a Babylon vector in
                        #   while there was one: Vector3Like (read) and
                        #   Vector3Ref (written through set alone). One of ours
                        #   handed to a BABYLON method read `_x` and got NaN —
                        #   the header says which way was safe
    color.ts            # Color3 and Color4
    plane.ts            # Plane and Frustum (X6.1f): the frame's six planes,
                        #   Babylon's GetPlanesToRef bit for bit (math-check);
                        #   near, far, left, right, top, bottom
  geometry/         # Surfaces as typed arrays (BABYLON_EXIT.md X1.2, X1.3):
                    #   what the world kit, the scatter props and the models
                    #   build, Babylon's arithmetic copied bit for bit. Imports nothing but
                    #   src/math/ and names its .ts imports, so Node loads it
    buffer.ts           # GeometryBuffer (positions, normals, uvs, uv2,
                        #   colours, indices — Float64Array where Babylon held
                        #   a number[], Float32Array where it held one) and
                        #   VertexData's merge, transform and ComputeNormals
                        #   (into doubles, or into a Float32Array rounding
                        #   as Babylon's does — a glass shard's, X6.1g);
                        #   mergeTransformed (MergeMeshes' merge, each member
                        #   under its own matrix) and bake (Mesh's
                        #   bakeTransformIntoVertices)
    primitives.ts       # createBox / createCylinder / createTorus /
                        #   createIcoSphere / createSphere / createPolyhedron /
                        #   createPlane / createDisc:
                        #   Babylon's Create*VertexData, same vertex order,
                        #   normals and UVs. createBox scales one cached cube
  core/
    Game.ts             # Orchestrator + main loop + all the PAGE's wiring.
                        #   Simulates no round: EVERY round is a match
                        #   (X2.5c C4) — a server's, or the page's own
                        #   (`localOwner`, net/LocalOwner.ts: opened per
                        #   round by `openLocalRound`, stepped only from
                        #   `updateWorld`, its held time handed over from
                        #   `tick`) — joined through one NetSession
                        #   and heard through ONE switch (`onNetEvent`). The
                        #   player, their hull and their gun are PREDICTED
                        #   here and reported. The authority questions are
                        #   `remoteRound`/`localRound` (`NetSession.local`):
                        #   restart, map, difficulty, and whether a pause
                        #   holds the world. The bench joins
                        #   its own match as a WATCHER and reads the fight
                        #   hash back over the owner channel.
                        #   Constructor is construction only; wiring is
                        #   wireSystems (+ subject methods),
                        #   installDomListeners, wireScreens; tick dispatches
                        #   one method per screen. Holds ONE ScreenStack and
                        #   never assigns a state — go/raiseLid/lowerLid, and
                        #   takeDown for what a screen means on screen. A LOST
                        #   device is deviceLost (X5.4i): the teardown, then the
                        #   page reloaded to the menu, or the boot's plate;
                        #   no build or match opened after it (deviceIsLost)
    deviceLoss.ts       # What a lost graphics device leaves the page
                        #   (X5.4i): the last loss in sessionStorage (its
                        #   time and the menu's notice), the loop guard —
                        #   answerLoss: a reload, or the boot's "No graphics
                        #   device" plate for a second loss inside
                        #   CONFIG.graphics.deviceLossWindow — and the notice
                        #   read once after the reload (takeLossNotice)
    ScreenStack.ts      # The state machine's shape as data: GameState, the
                        #   SCREENS table (what a lid covers, what holds the
                        #   page's own match, what owes a server's frame, what
                        #   is owed the scoreboard), and the raised-lid stack. A
                        #   new state does not compile without a row. `bench`
                        #   is the benchmark's step, outside the cycle; `viewer`
                        #   the dev map viewer's lid, the pause's row (X5.3b)
    InputManager.ts     # Keyboard/mouse + gamepad + TOUCH state, and rumble.
                        #   Three sources, one composition, one set of fields —
                        #   and the clock that says which device is in hand.
                        #   The gyro is polled here too, into its own look path
    GyroInput.ts        # Gyro aiming's sensor: devicemotion, iOS's permission
                        #   (asked from a gesture, retried on the next tap),
                        #   screen-orientation axes and PLAYER SPACE yaw off a
                        #   gravity estimate. Reports the sensor's real state
                        #   for the settings row; applies nothing
    CameraSystem.ts     # First-person cam at the eye; ADS zooms and slows by
                        #   the fitted optic, at the weapon's own rate. Owns
                        #   the frame's camera (FreeCamera.ts) and makes it
                        #   the frame's activeCamera
    FreeCamera.ts       # THE camera (X6.1f): Babylon 9.28's FreeCamera,
                        #   TargetCamera and Camera PORTED as written onto
                        #   src/math — setTarget, the view with the roll's up
                        #   vector, WebGPU's projection at the surface's
                        #   aspect, the world matrix and globalPosition, and
                        #   the CACHES that decide when each is recomputed;
                        #   what this game never reached (inputs, inertia,
                        #   rigs, ortho) named in its header and not ported
    cameraShake.ts      # The concussion rattle: a two-pole envelope over
                        #   smooth noise, three COSMETIC angles. One each in
                        #   CameraSystem and VehicleCamera; Game.shakeFrom
                        #   feeds whichever is running
    Sfx.ts              # Procedural WebAudio, spatialised, voice-capped —
                        #   plus SIXTEEN RECORDINGS: eight standing in for a
                        #   report, six for a mechanism the player works with
                        #   their own hands, and two for a blast, all a
                        #   preference and never a requirement. Two kinds of
                        #   SUSTAINED voice hang off the same rules and neither
                        #   is ever recorded; each is a class of its own below,
                        #   built here and reached only through Sfx's delegates
                        #   (engineOn…enginesOff, ambience…ambienceAllOff).
                        #   Owns the mixer's buses too: a dry tap into the
                        #   master and a wet tap into the convolver, per family
                        #   and again per (channel, family) PAIR, handed to
                        #   every layer helper as its FIRST argument — so a
                        #   fader reaches a sound's tail as well as its direct
                        #   sound, and moves a voice already sounding
    sfxCore.ts          # AudioCore: the whole of what Sfx lends its two voice
                        #   classes (context, noise buffer, buses, listener
                        #   distance, burst/tone, the pause flag), read live.
                        #   Plus MixBus, BurstSpec and Point. Types only
    EngineVoices.ts     # The hulls' engines: the driven hull's unpanned voice
                        #   and everybody else's in earshot, one graph
                        #   (buildEngine) for two powerplants, forked in
                        #   driveEngine because a rotor's note is GOVERNED
    AmbienceVoices.ts   # A place that makes a noise on its own (buildAmbience:
                        #   a roar, a LIST of humps, a breath and one
                        #   impulse-excited resonator per event row — nothing
                        #   scheduled, THREE kinds and no branch, and each
                        #   FITTED to a recording rather than tuned. A fire is
                        #   one hump with the events carrying the top; water is
                        #   two humps in the octaves the fire leaves empty,
                        #   with the events a garnish. docs/audio.md has both
                        #   tables). Owns the breath buffer and the spark
                        #   curves, which Sfx.playerHurt borrows
    samples.ts          # The recorded sounds: an id union and a url table,
                        #   nothing else. A weapon names a report row through
                        #   ReportVoice.sample, and so do all three hulls'
                        #   mg blocks; the reload's two, the bolt cycle's four
                        #   and the two blasts are named by Sfx itself, since
                        #   they belong to a moment, a beat or a blast rather
                        #   than to any weapon. Every url here is the OUTPUT of
                        #   `npm run audio`, and check-audio.mjs fails the build
                        #   if this file and audio/manifest.json disagree
    prefs.ts            # Remembered difficulty, map and loadout: the
                        #   localStorage round trip only. Ids that index a table
                        #   are validated, never trusted
    settings.ts         # Settings shape, defaults, localStorage. Applies
                        #   nothing — that is Game.applySettings, the ONLY
                        #   place a setting reaches whatever owns it
    PointerLockChase.ts # The pointer lock's TIMING: whether a lost lock is
                        #   the player leaving (a transition out, past
                        #   lockGrace) and when a resume's owed lock asks again.
                        #   Answers only — Game keeps requestLock and pause
    urlOverrides.ts     # The URL's session overrides of a display setting
                        #   (?gi= ?shadows= ?volumetrics= ?nominimap), read
                        #   ONCE and resolved against the setting Game hands
                        #   in; the `forced` list a capture files. Also the
                        #   URL-flag reader (?profile, ?gpu), and ?seed= — the
                        #   round seed every round of the session plays from —
                        #   and ?bench=, the benchmark's map; the renderer's
                        #   A/B switches (?nocull ?nofrustum ?cullcheck;
                        #   ?babylonworld went at X3.7b, tag
                        #   exit-babylonworld). Applies nothing
    shadowWindow.ts     # Where a directional shadow camera STANDS, and the
                        #   texel snap that stops its edges crawling. Both maps
                        #   place themselves with it — ShadowSystem's and
                        #   BodyShadows' — which is the point: two copies would
                        #   be two windows off one focus. One instance each,
                        #   never shared, since the snap is in ITS map's texels.
                        #   Also the light's view-projection as Babylon's
                        #   generator composed it (lightTransformToRef, the one
                        #   copy both read; ShadowLight, what a light is to
                        #   both: a plain pair, no Babylon light since
                        #   X5.3d) at WebGPU's depth range (HALF_Z_RANGE, a
                        #   constant since X6.1h: the scene engine's
                        #   isNDCHalfZRange before). (The 1x1 LIT texture a map
                        #   switched OFF is bound as went to render/TextureMaker
                        #   at X5.4d)
    proxyBoxes.ts       # What a soldier and a hull ARE to a shadow: boxes,
                        #   packed as instance matrices. RAGDOLL_BONES and the
                        #   collider — a hull's off its OWN fields (pos, yaw,
                        #   present; hullBodyToRef), never its mesh — shared by
                        #   BodyShadows and LocalShadows so a body throws one
                        #   silhouette under every light. No Babylon (a root
                        #   of check-babylon-free)
    renderId.ts         # The RENDER ID as a counter of ours with Babylon's
                        #   meaning (X5.4b): what the viewmodel's RenderCache
                        #   is keyed on, moved at the two points a frame
                        #   scene.render moved Babylon's and settled at its
                        #   evaluation — by our frame since X5.4f
                        #   (SceneFrame; off the scene's public observables,
                        #   with a DEV shadow against Babylon's id, before)
    SceneFrame.ts       # THE FRAME, ours (X5.4f): what scene.render() did for
                        #   this game, in its order — the frame id, the
                        #   animation ratio (Scene.animate's arithmetic over
                        #   the loop's delta since X5.4g), the camera's
                        #   update, the render id's two advances,
                        #   updateTransformMatrix (scene.updateTransformMatrix
                        #   ported at X6.1f: the frame's camera, activeCamera,
                        #   its view and projection held, their product and
                        #   the six frustum planes), the evaluation, the draw phase, the
                        #   post chain — called from Game.tick in its place;
                        #   there is no scene (X6.1h). Its points are
                        #   Observables of its own (core/Observable.ts) named
                        #   for the scene's they replace; it holds the frame's
                        #   clear colour (clearColor, the environment's) and
                        #   the constant-delta switch, Scene.MinDeltaTime /
                        #   MaxDeltaTime and renderTargetsEnabled as constants;
                        #   its host is our renderer's FrameHost (the game's
                        #   device, the loop's encoder and end of frame, the
                        #   frame's matrix and its clear colour). Brackets the
                        #   profiler's drawWorld and glow (timeWith, X5.4g)
    Observable.ts       # Babylon 9.28's Observable, Observer and EventState
                        #   PORTED as written (X6.1h): add / addOnce /
                        #   insertFirst, removal DEFERRED to a setTimeout and
                        #   skipped by a notification in progress, the mask,
                        #   notifyIfTriggered. Every observable in the game —
                        #   the frame's points, the loop's, the glow's two —
                        #   and what the frame adapter and the probes hang on
    CanvasSurface.ts    # THE CANVAS, ours (X5.4h): its WebGPU context and
                        #   format (configured by main.ts), its backing
                        #   store's size and scaling level — Babylon's
                        #   resize/setSize PORTED (clientWidth or the bounding
                        #   rect over the level, | 0), setHardwareScalingLevel
                        #   (applyRenderScale's setter), the render size and
                        #   aspect ratio every reader asks — onSized (where
                        #   _initializeMainAttachments ran: the clock's
                        #   sample), and adoptInput (what Babylon's scene
                        #   input manager did to the canvas element: tab
                        #   index, press/release default-prevented and
                        #   focusing, pointer capture, and the release it
                        #   made on a blur or a cancel with a press held)
    FrameLoop.ts        # THE LOOP, ours (X5.4g): what runRenderLoop,
                        #   beginFrame and endFrame did — the
                        #   requestAnimationFrame chain FrameCap admits, the
                        #   clock (FrameClock: Babylon's getDeltaTime and getFps,
                        #   its performance monitor's arithmetic ported), the
                        #   frame's begin and end as Observables of its own
                        #   (core/Observable.ts),
                        #   the frame id, the ONE submit (FrameSubmit) and the
                        #   profiler's present around it; stop(),
                        #   stopRenderLoop's port, the first step of a lost
                        #   device's teardown (Game.deviceLost, X5.4i; no hold
                        #   any more — no frame is drawn after a loss)
    teamView.ts         # Which side the player is LOOKING from: the one remap
                        #   between the authority's team INDEX and the team a
                        #   body is DRAWN and NAMED as, so every player sees
                        #   their own side as amber Valeguard. PRESENTATION
                        #   only — combat, conquest, the score and the wire
                        #   never ask. Written by Game.buildRound BEFORE
                        #   anything is built, because a kit is chosen when a
                        #   rig is merged and cannot be repainted after
    FrameProfile.ts     # Where a frame's milliseconds went, recorded
                        #   CONTINUOUSLY into a ring and captured BACKWARDS —
                        #   you feel the hitch, then press the button. SHIPS,
                        #   armed by a setting or ?profile, and costs nothing
                        #   at all while it is off. Allocates nothing while
                        #   recording (GC is what it exists to catch). Game
                        #   brackets the phases it already sequences, and
                        #   files the core's own step timing, as the page's
                        #   local match reports it, under `sim`, a root
                        #   (`fileTiming`, one call); no
                        #   system has heard of it. Handle: `window.__profile`.
                        #   The RECORDER only: lends the ring to profileReport
                        #   at a capture. A benchmark's ring is sized to its
                        #   script, labelled by segment, and HALTED at its end
                        #   rather than disarmed, so it can still be read.
                        #   Hooks the device and the window, nothing of a
                        #   frame's: the frame brackets drawWorld and glow,
                        #   the loop closes present (presented), both GPU
                        #   timers are ours (FrameTimer, PassTimer) — X5.4g
    profilePhases.ts    # The profiler's phase list (PHASES, the slot ids P
                        #   and SLOTS) and the tree it nests in (PARENT_OF,
                        #   ROOTS) — `sim` a third root beside `frame` and
                        #   `present`, with the core's five children; two
                        #   spans inside render (shadowPass retired at v38). Both halves read it, which is why it is
                        #   neither's — kept in either, they would be a cycle
    profileReport.ts    # What a capture SAYS: the ProfileReport shape (the
                        #   JSON the viewer reads; v14 adds SegmentStat.sim,
                        #   v16 drops the old host's hop, v17 adds blocks —
                        #   our renderer's take, read at the capture — v18
                        #   gpu.cull, our culls' GPU time off PassTimer, and
                        #   viewport, the size every frame was drawn at; v19
                        #   reads a halted ring's blocks at the halt; v20
                        #   drops blocks.handedBack, nothing going back since
                        #   X3.7b; v21 adds bodies, our body draws, which
                        #   no Babylon counter sees since X4.1d; v22 hulls,
                        #   our hull draws, the same since X4.2b; v23 view,
                        #   the weapon's, since X4.3c; v24 retires
                        #   drawOverlay, its groups empty since X4.3d; v38
                        #   retires Babylon's instruments — counters,
                        #   gpu.mainPass, pipelines.named, shadowPass — and
                        #   gpu.frame is our FrameTimer's, X5.4g),
                        #   buildReport, buildTrace and
                        #   the stats. Allocates freely and never writes the
                        #   ProfileRing it is lent
    PendingData.ts      # The page's READINESS (X6.1h): the scene's pending-
                        #   data list ported (addPendingData,
                        #   removePendingData, getWaitingItemsCount,
                        #   isLoading) and isReady, what scene.isReady()
                        #   answered — the list empty. The water's foam is
                        #   its one holder while it decodes; Game.pending,
                        #   read by the instruments alone (the frame
                        #   adapter's ready), proven equal to the scene's
                        #   on every frame at its hook's commit
    PipelineWarmup.ts   # When the building card may come down: the wait
                        #   for OUR renderer's pipelines — the round's
                        #   DECLARED list (DeclaredPipelines,
                        #   Game.roundPipelines: bodies, hulls, weapon, every
                        #   pool of ours) by name, and the map's
                        #   (PipelineCache's CompileProgress) — under
                        #   oursCapMs. Decides WHEN and draws nothing; the
                        #   vantages it stood the camera at went at X5.4c
    WheelPick.ts        # Which slice of a wheel the mouse, stick or finger is
                        #   being pushed toward, and what is no pick at all
    FrameCap.ts         # The frame-rate cap (Settings.fpsCap): the ADMITTER
                        #   our loop asks of every refresh (FrameLoop, X5.4g;
                        #   the engine's frame requester before), refusing a
                        #   refresh before the next frame is DUE. A deadline, not Babylon's
                        #   maxFPS accumulator, which turns a 30 cap into 20
                        #   on a panel a hair over 60 Hz. Rate 0 admits every
                        #   refresh. Also the SIMULATION's clock: `elapsed` is
                        #   the gap between the refreshes that took two frames,
                        #   which Game.tick steps the world by
    frameStats.ts       # The 1% low — the mean of the slowest 1% of a sorted
                        #   sample, unit-blind and allocation-free — so the
                        #   HUD's fps readout and a profiler capture state one
                        #   statistic. Imports nothing
    math.ts             # The scalar helpers more than one file needs: clamp,
                        #   clamp01, hermite, smoothstep, angleDelta. Imports
                        #   NOTHING, which is what makes it safe to import from
                        #   anywhere — a leaf, not a path into core/. config/
                        #   holds NUMBERS a designer tunes; this holds FUNCTIONS
                        #   with none in them. `hermite` is the raw polynomial
                        #   and `smoothstep` is the GLSL one that clamps — named
                        #   apart rather than by a suffix, because `01` cannot
                        #   mean an output range, an input clamp and a
                        #   precondition at once. Nothing with a single caller
                        #   belongs here
    recoilCurve.ts      # How a shot moves a thing: RecoilShape, RecoilAxis and
                        #   recoilGain — the arrest, the haul and the shoulder
                        #   the aim and the weapon on screen both run on.
                        #   Imports nothing but math.ts
    armSpring.ts        # One axis of a weapon held in two arms: a mass on a
                        #   damped spring, stepped in closed form at any dt.
                        #   ViewModel holds one per axis it trails on
    recoilVector.ts     # What ONE ROUND does, as arithmetic: hasString, the
                        #   first-shot ramp, the stance scale, the pattern
                        #   envelope (aimKick), the lateral sweep (sweepDrift),
                        #   the kick weight, the punch shock, the kick shape
                        #   for a stance and the action's two beats. No state
                        #   and no random draws — Player holds the string and
                        #   draws, and Player.recoilKick is still the one door
  entities/
    Player.ts           # Movement, sprint, crouch, jump, weapon state — the
                        #   local player as a PREDICTION, offline as in a match
                        #   (the core holds the real one, a SimPlayer); the
                        #   body is fields (mid, ellipsoid) the sweep moves as
                        #   a SweepBody; draws nothing and imports no Babylon,
                        #   telling its PlayerPicture what happened
    Momentum.ts         # What the player's body is doing over the ground, as a
                        #   velocity: walk (gather, brake, turn), drift (in the
                        #   air), leap, and met — what each wall the sweep
                        #   touched takes. Exact at any dt; moves nothing itself
    PlayerView.ts       # The player's PICTURE: the ViewModel on the camera,
                        #   the muzzle flash star (segments of the weapon's
                        #   tree, X4.3c) and the brass pool (pieces of the
                        #   casing's kit, which it builds — X4.4b). Client
                        #   only; told by Player (fired/stepped/cleared/stowed)
    fades.ts            # The FADING pools as data (X4.6e): the four kits (a
                        #   spark, a dust disc, a scorch, a blob) and a fade —
                        #   its mesh's node, its visibility, its paint's slot.
                        #   No Babylon
    pieces.ts           # The effect pools' PIECES as data (X4.4b): a kit a
                        #   kind (its segments — arrays, paint, local sphere,
                        #   the transform its mesh was dressed with, its
                        #   parent), a piece a node a segment composed as the
                        #   mesh was, bit for bit, and writePieceDrawing — the
                        #   cel parts gated on THIS frame's sphere, as a
                        #   hull's segments are; worldSphere, shared with the
                        #   posed debris (poseView), and composeNode. No Babylon
    HealthRegen.ts      # A person's regen: the lock after a hit and the curve
                        #   back to full. One held by Player (predicting) and
                        #   one by src/sim/SimPlayer (authoritative), so the two
                        #   heal to the same cap at the same rate
    stance.ts           # The crouch's geometry: the eye and the hit sphere's
                        #   centre above the feet for a blend, and the blend's
                        #   easing. One copy for all five bodies that crouch
                        #   (Player, Bot, NetSoldier, src/sim/SimPlayer, the
                        #   death cam's corpse), so the eye and the sphere
                        #   cannot come down apart
    ViewModel.ts        # The first-person weapon: carried gun + gloved arms
                        #   (the near soldier's own hand and cloth, hand.ts and
                        #   figure.ts, in the viewer's kit) on the camera,
                        #   hip/ADS/sprint/reload/muzzle-load, sway, bob, and
                        #   the kit turntable with the dark card behind it,
                        #   fitted to the BAY the kit screen reports.
                        #   Builds every weapon, enables one. Its tree is
                        #   joints (viewTree.ts), read as Babylon read nodes,
                        #   and every part a segment our renderer draws
                        #   (X4.3c; the glasses and the card, painted from a
                        #   canvas of its own, X4.3d)
    viewTree.ts         # The viewmodel as JOINTS (X4.3b): the JointTree whose
                        #   root is the camera's stand-in, every SURFACE and
                        #   the joint it is drawn at — a ViewSegment our
                        #   renderer draws (X4.3c: a Part, the mesh's two
                        #   flags and its role — opaque, glass or the kit
                        #   card, X4.3d; toSegment, segmentOf, segmentBounds),
                        #   none parented and none a Babylon mesh — the
                        #   per-frame evaluation (syncSwitches, draw: every
                        #   surface on and visible, the segments it found
                        #   handed out) and the readers, out of rigJoints'
                        #   RenderCache, keyed on the RenderId it is handed
                        #   (X5.4b)
    ReloadGesture.ts    # The reload decided, not drawn: a pure function of
                        #   phase, seconds and dry/tactical giving the weapon's
                        #   curve and its impact rings, both hands, both
                        #   magazines (the spent one a clone), the bolt or
                        #   slide, and the head looking down at the work.
                        #   ViewModel draws it on a BODY joint that takes
                        #   the inverse of that look
    magWell.ts          # How deep a seated magazine stands in its weapon, off
                        #   the two models' triangles: what the reload offers a
                        #   fresh one clear of
    weaponKit.ts        # The build accumulator every weapon model is written
                        #   in + WeaponParts and WeaponSights (rail, or fixed),
                        #   the ReloadSpec a model declares (its pose, and the
                        #   catch/handle/bolt/slide a dry reload closes),
                        #   and the five colour groups a weapon merges into —
                        #   which are also what a finish repaints — and the
                        #   primitives: box, slab, upright, picatinny, shell,
                        #   built as Parts on src/geometry/ buffers under a
                        #   build-time frame; `merge` (and `lit`, for a
                        #   reticle) is where they become SEGMENTS our
                        #   renderer draws (X4.3c), hung from the viewmodel's
                        #   joints (a weapon's live parts are joints of its
                        #   ViewTree)
    RifleModel.ts       # The battle rifle, an FN SCAR-H measured off the
                        #   maker's photographs of both sides: sections run
                        #   along the bore, bevelled profile slabs and
                        #   contoured lofts, its hardware and its magazine
                        #   black on every finish
    CarbineModel.ts     # Bullpup burst carbine, a FAMAS F1 measured off a
                        #   scale drawing and photographs — magazine behind
                        #   the grip, a rail between the two walls of the carry
                        #   handle over an OPEN window, a notched handguard, a
                        #   folded bipod. Its BORE is not y = 0: the barrel is
                        #   screwed into the chamber the ejection port is cut in
    SmgModel.ts         # The SMG, a SIG MPX measured off the maker's square-on
                        #   photo (reference-media/smg.png) — a fluted upper,
                        #   a handguard and a folding skeleton stock cut right
                        #   through, a flared magwell ahead of an oval guard
                        #   and a magazine curved hard forward
    DmrModel.ts         # Semi-auto marksman rifle, an HK G28 measured off
                        #   the maker's side-on photos — long octagonal
                        #   handguard with clip-on panels, shallow lower, black
                        #   magazine, cheek saddle on a sliding stock
    SniperModel.ts      # Bolt-action sniper rifle, an Accuracy International
                        #   AXMC measured off side-on photos — a flat action
                        #   with the port cut through it, an octagonal
                        #   KeySlot forend, a folding skeleton stock, the BOLT
                        #   in a joint of its own so the cycle works it, and
                        #   the brake in another so a scope never shows it
    bipod.ts            # The folded Harris under the DMR and the sniper,
                        #   black on every finish
    LmgModel.ts         # Belt-fed light machine gun, an FN M249 measured off
                        #   FN's and the US services' side-on photos — a pressed
                        #   receiver with a channel down each flank, feed cover
                        #   and split rail, a vented shield over the barrel, a
                        #   belt of linked rounds out of a black pouch, the
                        #   carry handle and the bipod folded
    PistolModel.ts      # Sidearm, a Colt M45A1 (the modern 1911) measured off
                        #   side-on photos of both its sides — the one
                        #   weapon that does not call optics.ts: its notch and
                        #   blade are its own and are all it ever wears, on a
                        #   slide that is a joint of its own so a dry reload
                        #   can hold it back on the stop
    opticKit.ts         # What the sights are built out of: the rail clamp, its
                        #   bolts and lever, knurled caps, a lined bore, an
                        #   eyecup, a one-faced lens, the folded back-up irons,
                        #   and the colours a sight is painted in
    optics.ts           # Every optic assembly, built onto whichever weapon's
                        #   OpticMount asked for them, and every number a sight
                        #   PICTURE depends on — segments our renderer
                        #   draws, the reflex's and the holo's glass among them
                        #   (role "glass", colour and alpha plain data on the
                        #   segment, no material made). Past ~4x the
                        #   cone is bounded by the SCREEN rather than by the
                        #   rail, which inverts how a new one is solved
    weapons.ts          # WeaponId + WeaponSetup + FireMode (the fire selector
                        #   resolved), + SIDEARM/PRIMARY_WEAPON_IDS
    sights.ts           # SightId + magnification -> FOV, sensitivity, zoomComp
    equipment.ts        # EquipmentId + the resolution of an AT item into an
                        #   ordinary WeaponSetup (no fall-off, no spread, no
                        #   reload, `magSize` IS a life's ammunition) and into
                        #   the OrdnanceEffect a detonation is spent through —
                        #   and `resolveOrdnance`, the one place it is spent,
                        #   called by the core alone (a client predicts no blast)
    throwables.ts       # ThrowableId (frag | molotov), the kit order, and the
                        #   pouch size every side asks — the throwable slot's
                        #   `equipment.ts`, with no WeaponSetup behind it
    finishes.ts         # FinishId + the sixteen finishes (real ones: coats,
                        #   plates, woods), every one of them offered on every
                        #   weapon, and the repaint over its colour groups. The one kit table that decides
                        #   nothing
    Combatant.ts        # Team + the shared shootable/shooter interface
    Vehicle.ts          # ONE hull of any KIND: the collider box as fields —
                        #   `pos`, `yaw`, `present` (the only MOVING solid
                        #   thing in the game, and invisible to the nav graph
                        #   for the reason a corpse is) — the drive, the
                        #   ten GROUND CONTACTS it stands on and the
                        #   rate-limited climb that rides it over a car, the
                        #   leading-end collision sphere, the turret's slew,
                        #   BOTH guns' clocks and angles (the second seat's gun
                        #   holds a WORLD bearing exactly as the turret does,
                        #   which is what lets the two seats aim
                        #   independently), which of its two SEATS are filled,
                        #   the ground half of its lean, `rideableAt` (the
                        #   climb band spent on
                        #   where the hull is ABOUT to be, which is the whole
                        #   of an AI driver's road graph), and what a hull
                        #   feels of each DamageKind. Takes a `VehicleSpec` and
                        #   a `HullFrame` and knows no kinds; `armed` and
                        #   `flies` are the only two questions anything asks
                        #   about one. It also FLIES, on a hull that states a
                        #   `flight` block — and `standOnGround` has never heard
                        #   of that: what a rotor does to the ground model is
                        #   `lift`, an addend that is 0 on anything else, so a
                        #   hover is an equality and the plank is a landing
                        #   floor. Its three muzzles are ARITHMETIC off those
                        #   fields and the drawn pose (`hullFrame.ts`).
                        #   SIMULATION only — src/math, no mesh, no rig, no
                        #   scene; what it looks like is `VehicleView`, told
                        #   through one `HullPicture` the five things a picture
                        #   cannot poll. Knows nothing about a player
    VehicleView.ts      # One hull's PICTURE: the rig its kind's model builds
                        #   (its body joint stood where the collider box
                        #   stands; not what a shadow draws), the belts' run,
                        #   the whips and the paint. Copies `Vehicle.pose`
                        #   onto the joints, follows `present`, chars on the
                        #   `wrecked` it is told (a flag the drawing reads);
                        #   Game.drawHulls draws it once a frame before the
                        #   render, an instance of its kind's kit (X4.2b);
                        #   reads its hull and never writes it. Client only
    hullFrame.ts        # Where a hull's guns and sight ARE, no Babylon:
                        #   `HullFrame` (a kind's joint offsets and the three
                        #   extents the drive reads off the drawing, stated by
                        #   each kind's frame file, which its model imports and
                        #   places its joints from),
                        #   `HullPose` (what those joints hold AS DRAWN) and
                        #   `hullPointToRef`, the float32 joint chain replayed
                        #   bit for bit; and `hullBodyToRef`, its first link —
                        #   the collider box's frame, which both shadow maps
                        #   draw a hull's box off
    hullSeats.ts        # The two chairs in a hull (`CrewSeat`: `DRIVER`,
                        #   `GUNNER`), the order they fill in (`SEATS`), and
                        #   `chooseSeat` (which one a person gets — the
                        #   driver's first, one rule for both processes).
                        #   Imports nothing, so the authority's roster names a
                        #   seat without pulling in a hull
    HullSprings.ts      # What a hull's own mass does to its sprung body: the
                        #   pitch, roll and heave springs on one travel budget.
                        #   Writes the pose's `sprung` channels behind the
                        #   guards the node had (a muzzle rides them, so they
                        #   are simulated on both sides) and nothing else;
                        #   handed the drive's acceleration, the ground's jolt
                        #   and the gear's load. No Babylon
    HullWhips.ts        # The whip antennae bending in the drive, the
                        #   mast feet's rotation and the wind — the one part of
                        #   a hull's picture with springs of its own. Told each
                        #   step by `VehicleView`; nothing reads it back.
                        #   Client only
    FlightModel.ts      # The rotor, for a hull whose spec states `flight`:
                        #   the spool, the disc's commanded attitude, the
                        #   cyclic, thrust and collective, and the attitude a
                        #   hull on the wire is drawn at, worked back out of
                        #   its motion. Owns no position or velocity — those
                        #   stay `Vehicle`'s and are handed in
    vehicleKinds.ts     # The list of kinds that exist, and the ONE place a
                        #   kind becomes a name, a spec and a frame — no Babylon,
                        #   the authority builds from it. A map's
                        #   `VehicleSpawnDef.kind` is resolved here
                        #   (`resolveKind`), and the default (a tank) is written
                        #   down once. Plus `HULL_REACH` (X4.2d), read over the
                        #   whole table: how far a hull's fire lands from a
                        #   muzzle and how far a viewer's eye stands from what
                        #   of him it can hit — the hull draw distance's floor
    vehicleModels.ts    # What each kind LOOKS like: `Record<VehicleKind,
                        #   VehicleModel>`, the client's twin of `VEHICLE_KINDS`
                        #   keyed by the same union, so a kind cannot have a
                        #   row in one and not the other; and `hullKits`,
                        #   every kind's drawing in both views' colours, which
                        #   our renderer draws hulls as (X4.2b) — in a DEV build
                        #   with every kind's muzzles and sight swept against
                        #   the gun-reach floor's measured term, a throw past it
                        #   (`checkMuzzleReach`, X4.2d's review). Client only
    tankFrame.ts        # The tank's joints and running-gear extents as
                        #   numbers (`TANK_FRAME` and the constants it is
                        #   derived from) — no Babylon; `TankModel` imports them
                        #   and places its nodes from them
    truckFrame.ts       # The truck's (`TRUCK_FRAME`): the wheels' extents and
                        #   the roof station's joints. `tankFrame.ts`'s rule
    snowTruckFrame.ts   # The snow truck's (`SNOW_TRUCK_FRAME`): the truck's, its
                        #   contacts out at the track units' end wheels
    heliFrame.ts        # The helicopter's (`HELI_FRAME`): the skids' extents
                        #   and the chin gun's joints. `tankFrame.ts`'s rule
    vehicleRig.ts       # What every vehicle's DRAWING is: the joints a hull's view
                        #   writes and the three CLOSURES a model hands back — `setRun`,
                        #   `reset`, `paint`. `setRun`'s FOURTH argument is the
                        #   rotor, for the reason its third is the steer: a
                        #   tracked hull's powerplant is already in the first
                        #   two figures and a rotor is not. Plus `Box`/`Cyl`,
                        #   the merge every
                        #   model draws with, the one whip builder (`whip`)
                        #   and the one `reset` (`resetRigPose`) all three
                        #   kinds share. A hull is `Part`s until `segment`
                        #   merges it into ONE segment a call, whatever colours
                        #   are in it: a KIND's drawing, built once, and a side a
                        #   table of colours over it (`segmentOf`, `HullKit`),
                        #   one palette over every kit (`hullPalette`). What a
                        #   colour is a coat of (`HullPaint`) and what runs or
                        #   turns without a joint (`HullDrive`) are said here.
                        #   The joints are OURS (a `JointTree`, its first joint
                        #   the collider box's frame; BABYLON_EXIT.md X4.2a),
                        #   the drawing composed and written for our renderer
                        #   once a frame (`composeHull` from Game.fadeHulls,
                        #   `writeHullDrawing` from Game.drawHulls,
                        #   each segment size-gated),
                        #   switched as one (`setHullRigEnabled`) and painted
                        #   charred by a flag (`paintRig`). A kit carries the
                        #   hull's one whole-hull MEASURE (`HullMeasure`,
                        #   `measureHull`) and flags the segments its model's
                        #   DETAIL list names, which a far hull draws without
                        #   (X4.2c, the detail tier; the size gate stays per
                        #   segment under it) — the measure the draw
                        #   distance's fade is asked of too (X4.2d). No numbers
    TankModel.ts        # The tank's RIG, a Leopard 2A6: its joints, the
                        #   fifteen segments hung off them, and which of those
                        #   drop at range (its DETAIL list). The drawing is the
                        #   three below, the joints the simulation reads
                        #   `tankFrame.ts`'s, the extents that are RULES CONFIG's
    tankGear.ts         # Its running gear: a belt of links a side over seven
                        #   road wheels, an idler, a sprocket and rollers, all
                        #   driven by how far the track has run
    tankHull.ts         # Its hull: tub, skirts, glacis, engine deck, tail
    tankTurret.ts       # Its turret (the arrowhead, dischargers, baskets,
                        #   sights), main gun and cupola gun
    tankKit.ts          # What it is painted in a side, and what each colour is
                        #   a coat of
    hullDrawing.ts      # `Drawing`: one segment's parts as they are gathered, and
                        #   the shapes a vehicle is drawn with. All three kinds';
                        #   names no vehicle
    trackLoop.ts        # Any tracked vehicle's belt: the loop round its wheels
                        #   cut into whole links, and a link's boxes at each
    TruckModel.ts       # The gun truck's RIG, an Oshkosh JLTV: its joints, the
                        #   fourteen segments hung off them, which of those drop
                        #   at range, and the four clearances the drawing owes.
                        #   NO main gun: `VehicleRig.gun`/`muzzle` are null, which
                        #   is what `Vehicle.armed` reads
    truckKit.ts         # What it is painted in a side, the cab's section, and the
                        #   words for laying a sheet or a bolt on its flank
    truckCab.ts         # Its armoured cab: shell, doors, windows, windscreen, roof,
                        #   steps, mirrors
    truckBody.ts        # Its soft ends: hood, wings and bumper; bed, load and spare
    truckGear.ts        # A wheel, the spare, and the four corners they are hung at
    truckGun.ts         # Its weapon station: a REMOTE one, so nothing on it is for a
                        #   hand — there is no player model to put there
    SnowTruckModel.ts   # The snow truck's RIG: the truck's cab, bed and gun on four
                        #   track units, the front pair of which steer
    snowTruckGear.ts    # A track unit, its belt and wheels DRIVEN as the tank's are,
                        #   and the axles the four hang from
    HeliModel.ts        # The helicopter's RIG, an AH-1Z Viper: its joints, the
                        #   thirteen segments hung off them, which of those drop
                        #   at range, and the five clearances the drawing owes.
                        #   `gun`/`muzzle` null and `turret` an INERT joint, so
                        #   `aimMg` needs no branch. Both rotors turn off
                        #   `setRun`'s FOURTH argument
    heliKit.ts          # What it is painted in a side, the sections its airframe
                        #   is drawn through, where the mast stands, and the words
                        #   for laying a door or a seam ON a section
    heliHull.ts         # Its airframe: cockpit, fairing, sensor ball, canopy,
                        #   boom, fin; and its skids
    heliPower.ts        # Its pylon, engines and two rotors
    heliArms.ts         # Its wings and what hangs under them, and the chin gun.
                        #   A TURRET and not a door gun: nothing may promise a
                        #   body standing at it
    callsigns.ts        # What to call an AI on the scoreboard: roster index ->
                        #   phonetic name, derived on both sides, never sent;
                        #   `bodyName`, which every screen names a body through
    squads.ts           # Who is in a squad with whom: a run of four slots in a
                        #   team's block, one rule for the core and the page;
                        #   and the words for whether one may be spawned on
    Bot.ts              # Bot FSM (advance/hunt/engage/takeCover/suppressed/
                        #   retreat/capture) + movement, aim, magazine, peek.
                        #   Simulation only: src/math, no rig, no Babylon;
                        #   `shown` says whether the body is in the world
    BotMemory.ts        # One bot's decaying picture of the fight (src/math)
    SquadRadio.ts       # One TEAM's board: its squads' contact calls and the
                        #   marks its own deaths leave. Cues, never targets
    BotSkill.ts         # skill scalar -> BotProfile; difficulty tiers
    SoldierModel.ts     # The bot rig — joints and fifteen segments — + the
                        #   per-side KIT it is painted and shaped in, built ONCE
                        #   a side as segment geometry (soldierKits, never a
                        #   Babylon mesh) + the poser that writes a solved pose
                        #   onto the joints (arms IK'd onto the rifle), and the
                        #   RagdollSubject interface. writeRigDrawing writes a
                        #   body's segment matrices and writeRigCentres their
                        #   bounding centres, which our renderer draws it off
                        #   (render/BodyDraw, BABYLON_EXIT.md X4.1d). That is
                        #   the FAR body; writeRigFigure writes the joints the
                        #   near one is skinned to
    soldierFigure.ts    # The NEAR soldier: each side's figure as one skinned
                        #   mesh, clothes, gear and lenses, on the same rig —
                        #   FIGURE_JOINTS, buildFigure
    wornEdges.ts        # Which edges of a weapon's or a tank's parts are worn: every
                        #   corner's distance to each sharp side of its triangle
    soldierRifles.ts    # The two rifles a near soldier holds: a carbine and a
                        #   wood-stocked assault rifle, pictures only
    figure.ts           # The mesh a figure is modelled in: a Form (rounded
                        #   sections as one surface), a skin over it, and what
                        #   lies on it (panel, strap, slab, tube), each vertex
                        #   riding a joint and the one it hangs off
    hand.ts             # What a hand is closed ON (Hold) and how (HandFit), and
                        #   a soldier's hand drawn on one (drawHand)
    handSkeleton.ts     # A hand's joints, how far each bends, and twenty-one
                        #   angles as a matrix a joint (poseHand)
    handMesh.ts         # The gloved hand itself: one sheet out of a distance
                        #   field and the pads on it, bound to the joints
    handHolds.ts        # What a hand takes that no weapon states: magazines,
                        #   catches, the bolt, the throwables, a soldier's
                        #   rifle; and the poses that close on nothing
    handFits.ts         # GENERATED by `npm run hands`: every hold's wrist and
                        #   joint angles, measured off the models
    viewHands.ts        # The player's two hands: the cue between two fits, the
                        #   forearm, and what the fingers do of themselves
    rigJoints.ts        # A rig's joints as OUR hierarchy, no Babylon — a
                        #   soldier's, (X4.2a) a hull's and (X4.3b) the
                        #   viewmodel's: local channels (and the viewmodel's
                        #   quaternion, pivot and camera root), float32 world
                        #   matrices the rig owns (bit for bit the
                        #   TransformNodes'), a fresh chain, a joint POSED off a
                        #   ragdoll's pose array (Joint.pose), the body's one
                        #   measure (the root capsule's sphere), and
                        #   RenderCache, Babylon's render-id cache reproduced
                        #   for the viewmodel's readers (on our render id,
                        #   core/renderId.ts, since X5.4b)
    soldierBones.ts     # The ragdoll's bone table, no Babylon: BoneJoint,
                        #   BoneSpec and RAGDOLL_BONES (each bone's box and
                        #   mass in its joint's frame), measured off
                        #   SoldierModel's box lists. RagdollSystem's bodies
                        #   and proxyBoxes' shadow boxes are read off it
    soldierPose.ts      # What a pose IS, as numbers, no Babylon: SoldierPose
                        #   and REST_POSE (gait any way, aim, twist, crouch,
                        #   the rifle's kick, carry and reload), solveSoldier
                        #   to the joint channels, the skeleton's measures the
                        #   rig is built from, and the bot's MUZZLE replayed
                        #   off them in src/math, bit for bit the node chain
    gaitTable.ts        # GENERATED (`npm run gait`): a human stride at each
                        #   of eight speeds, on a soldier's leg
    soldierGait.ts      # Reading it: strideLength, and where both boots, the
                        #   hips and the pelvis are at a speed, a heading and a
                        #   phase (strideAt); sideways, backward and crouched, and
                        #   how far the legs turn to a heading (legsTurn)
    soldierBuild.ts     # How one soldier moves that the next does not: the
                        #   slot's build (buildOf), and PLAIN, a simulation's
    bootRoll.ts         # How a boot turns about its heel or its toe; no
                        #   import, since the gait's generator loads it too
    footPlant.ts        # A DRAWN body's boots held where they came down, laid
                        #   on the ground there, and stepped back under a body
                        #   that has turned: FootPlant, the page's alone
    SoldierMotion.ts    # One body's motion turned into a SoldierPose: gait
                        #   phase, velocity in the feet's frame,
                        #   kick, reload, ready. Bot and NetSoldier drive the
                        #   same one the same way
    facet.ts            # The faceted LOFT (chamfered cross-sections joined;
                        #   `loftAlongZ` lays one down a fuselage), the
                        #   bevelled SLAB (a side profile extruded, concave
                        #   allowed, holes cut through it), the LATHE (a section
                        #   turned about the bore) and its KNURL, the convex
                        #   SOLID between two faces and a
                        #   ROD laid at any angle, all shaded flat and merged
                        #   beside boxes; each a Part on a GeometryBuffer, no
                        #   scene and no Babylon import. The far soldier and its rifle are cut
                        #   from the loft, the first-person rifle from both;
                        #   the slung launcher is still boxes
    platework.ts        # Four more for a vehicle: a part TURNED on a lathe (a
                        #   dished wheel, a dome), an oval SHELL (an engine's
                        #   cowling, with its mouth), a plate given as its CORNERS,
                        #   and `bent`, which sweeps a part already made
    NetSoldier.ts       # Somebody else, drawn from the wire: one rig, the
                        #   interpolation buffer behind it, the gait its boots
                        #   are heard off, the slung launcher the roster says
                        #   it carries (`setLauncher`), no behaviour at all
    GrenadeModel.ts     # What a grenade looks like — body, fuse pip, and the
                        #   blink that reads the fuse. The frag's kit's parts
                        #   (`grenadeParts`), built once by GrenadeFx, whose
                        #   `GrenadeBody` the wire's ghosts reuse
    MolotovModel.ts     # What a molotov looks like — bottle, neck, and the lit
                        #   rag that is its tell. One statement of the parts,
                        #   made twice: the bottle's kit for GrenadeFx's
                        #   `GrenadeBody` (the pool's and the wire's ghosts,
                        #   X4.4b) and segments for the viewmodel's fist (X4.3c)
    RpgModel.ts         # The launcher on the shoulder and the rocket that
                        #   leaves it (`rocketParts`, the rocket's kit, X4.4b).
                        #   An RPG-7 with its PGO-7 and a PG-7V, off
                        #   photographs; built from the SHOULDER, the one
                        #   weapon with a `hipYaw` of its own, and the one
                        #   whose loaded ROUND is a node that comes out
    MineModel.ts        # The mine in the hands and the plate in the road
                        #   (`minePieceParts`, the laid mine's kit, X4.4b). The
                        #   one thing in the kit that is not a weapon at all
  systems/
    BattleSystem.ts     # Bot pool, AI scheduling, LOS, squads, the bench.
                        #   The core's alone (the page builds none).
                        #   Simulation only: src/math, no scene, no camera
    VehicleViews.ts     # The fleet's PICTURE: one VehicleView per hull, by
                        #   hardstanding, each with its kind's model; built by
                        #   `installMap`, stepped after every
                        #   `VehicleSystem.update`, drawn by Game.drawHulls
                        #   once a frame before the render (X4.2b), taken down
                        #   by `teardownMap`. Client only
    ConquestSystem.ts   # Flags, meters, tickets, bleed, spawns, planSquads,
                        #   what a bot's flag means to it (`zoneFor`), and
                        #   `scatterSpawn` — the core asks all three.
                        #   Babylon-free; a scattered spawn is `src/math`'s
    SpawnGround.ts      # Where round a flag, or beside a squadmate
                        #   (`pickBeside`; `openBeside` asks without
                        #   drawing), a body comes back in: each
                        #   flag's standable spots, found once a round, and
                        #   the draw that refuses one an enemy can see. The
                        #   core's alone; home spawns stay `scatterSpawn`'s
    ScoreBook.ts        # The round's board: points, kills and deaths, one row
                        #   per roster SLOT. A ledger, not a system — no update,
                        #   reaches nothing. ONE, held by SimCore offline and
                        #   on the authority alike, and `awardKill`, `awardZone`
                        #   and `paysKiller` are the one place each that a
                        #   payout's shape is decided — called by that one core
    RoundRandom.ts      # The ROUND's seed and every outcome stream drawn from
                        #   it (the cones, the spawns, a crew's lay), one per
                        #   shooter, reseeded in place once a round by the
                        #   core; the page keeps its own for STREAM.player (its
                        #   cone) alone. Not a system — reaches nothing. Also
                        #   `freshSeed`, `parseSeed` and `UNDRAWN`
    killRules.ts        # `settleKill`: the killer's row, then the victim's door
                        #   if a bot fell. Every door onto a kill in the core
                        #   goes through it, against SimCore's `KillLedger` (a
                        #   match client's predicted round hands NO_LEDGER).
                        #   Also `DeathCause`, the vocabulary simulate files,
                        #   and the person's AUDIT door (`personDown`) SimCore
                        #   files a person's death under
    hullRules.ts        # What a hull does, stated once, for the core: the main
                        #   gun, the cupola gun, the tracks (`crushSweep`), the
                        #   driver a crush is credited to, and a crew's death.
                        #   No picture — Game draws off what the guns return;
                        #   SimCore hands in a `HullRules` context, and Game a
                        #   second only for a match client's PREDICTED round
    CaptureZoneSystem.ts# Flags drawn in the world: a ring of stones and paint, a
                        #   flag on its pole; every surface render/ZoneDraw.ts's,
                        #   no mesh (X4.6b)
    FlagCloth.ts        # One flag: the pole and a Verlet cloth flown in the wind,
                        #   its vertices written into ZoneDraw's buffer as it moves
    BulletMarks.ts      # The holes a round leaves behind: a ring of pooled
                        #   SLOTS, each a frozen world and sphere, cel-lit so a
                        #   mark belongs to the wall on every map, and stood
                        #   on the STATIC world only (`CombatFx`'s fourth
                        #   pool); its shapes, paints and depth bias, drawn by
                        #   our renderer (Game.drawMarks, X4.4b). No Babylon
    CombatFx.ts         # A round's PICTURE: pooled tracers, sparks, dust discs
                        #   and the marks, fed by `CombatSystem.onRound` and
                        #   `drawRounds`; the impact (and its sound) on the
                        #   tracer's arrival clock. The tracers (pieces of the
                        #   kit it builds) and the marks are our renderer's
                        #   (X4.4b), the sparks and discs too since X4.6e (fades
                        #   of the two kits it builds); nothing is posed for the
                        #   warm-up. Client only
    CombatSystem.ts     # Hitscan, fall-off, the head zone, the cone; raises
                        #   `onNearMiss`, `onRound`, `onShotPath`. Babylon-free
    GrenadeSystem.ts    # The one thing that isn't hitscan: the flight, the
                        #   fuse, the molotov's fire, and the ground probe
                        #   under a blast. `blastAt` is the one blast in the
                        #   game and `drawBlast` the one place one is drawn
                        #   (it raises `onBlast`). Babylon-free; positions are
                        #   plain `pos`/`at` fields
    FirePatch.ts        # One molotov's fire as a picture: burning ground to
                        #   the burn's own edge, laid on the real floor and
                        #   ended at walls, and the flames on it. Client only
    FireSmoke.ts        # The smoke over a fire while it burns, a molotov's
                        #   and a barrel's: a closed form of the clock, over
                        #   head height, in the blasts' billows. Client only
    GrenadeFx.ts        # The grenades' PICTURE: a `GrenadeBody` per slot
                        #   (tumble, pip — two pieces of the frag's and the
                        #   bottle's kits, which it builds, drawn by our
                        #   renderer, X4.4b), a FirePatch per fire slot
                        #   (drawn by render/FlameDraw.ts), and the
                        #   BlastFx. Reads
                        #   `flights`/`fireSlots`, fed
                        #   `onBlast`/`onIgnited`/`onBurntOut`. Client only
    BlastFx.ts          # Six of a blast's eight layers, DRAWN: flash,
                        #   fireball, surge, sparks, burning trails and column,
                        #   every one a billow in BlastShader. One BATCH per
                        #   blast (and one for sparks and trails), its sphere
                        #   set by hand; motion in closed form; no mesh —
                        #   render/BlastDraw.ts draws the batches (X4.4c),
                        #   its two icospheres src/geometry/'s (X6.1g).
                        #   Client only
    Plume.ts            # The column of ash over a crater (SkySpec.eruption):
                        #   where each billow is by the sky's clock, and what it
                        #   is drawn with. Drawn by a second render/BlastDraw.ts,
                        #   the explosions' program under PLUME. Client only
    AntiTankSystem.ts   # The AT kit in the world: the rocket pool (the SECOND
                        #   thing that isn't hitscan), the mine pool, the arm
                        #   clocks and the hull trigger. Owns no blast and has
                        #   never heard of a tank — it asks `hullNear` and
                        #   announces `onDetonated`, and Game spends both.
                        #   `launchToward` is a bot's rocket at a POINT.
                        #   Babylon-free; positions are plain `pos` fields
    AntiTankFx.ts       # The AT kit's PICTURE: a `RocketBody` per rocket slot
                        #   (faced down its flight, motor guttering off metres
                        #   flown) and a `MineBody` per mine (lamp off the arm
                        #   clock), posed off `rocketSlots`/`mineSlots` — each a
                        #   piece of the kits it builds, drawn by our renderer
                        #   (X4.4b). Client only
    GlassSystem.ts      # Breakable panes: the segment sweep and the break —
                        #   the box out of the queries and the push-out, and
                        #   the nav graph with the fields over it, all on the
                        #   frame it happens. The one mutable thing in the
                        #   world, monotonically so, and every CLEARED pane
                        #   comes out of the list `openBox` re-severs against
                        #   or a second break puts the first one's wall back.
                        #   Raises `onBreak`/`onBroken`.
                        #   Babylon-free
    GlassFx.ts          # A break's PICTURE: the pane's vertex range collapsed
                        #   in its merged glazing (`onBroken`: our renderer's
                        #   buffer). No collider is a mesh (X5.3e), so the
                        #   picture is all it writes.
                        #   Client only
    PhysicsWorld.ts     # The ONLY Havok in the game: the engine, the map as
                        #   one static body per 48 m block (a single compound is
                        #   quadratic in its shapes) built on the raw API — the
                        #   floor from GameMap.terrainGeometry — and the
                        #   fixed-step clock, whose substep teleports and syncs
                        #   the clients' raw bodies (`WorldBody`) in the
                        #   plugin's order. A body's pose is seven numbers in an
                        #   array; it reaches no node, mesh or scene (Babylon-
                        #   free, held by check-babylon-free). Owns no bodies
                        #   but the world's — its three clients do. Exports
                        #   loadHavok(), which main.ts awaits before there is a
                        #   Game
    havok.ts            # Havok's raw HP_* API in one dialect: the world
                        #   (created with its gravity — there is no plugin), the
                        #   handle types, [Result, value] unwrapped, the enums,
                        #   and each call spelled as Babylon's HavokPlugin
                        #   spelled it (reads and 6-DoF constraints included),
                        #   so the port off the plugin is bit-for-bit.
                        #   Babylon-free; imports @babylonjs/havok as a type only
    poseView.ts         # Where a body's pose array meets what it is DRAWN as
                        #   (X4.4c: no node any more): PosedPiece and
                        #   writePosedDrawing (a shard's or chunk's world
                        #   composed off its pose, gated on this frame's
                        #   sphere — Babylon's latch dropped), the
                        #   creation park (parkedPose), placing a body
                        #   (storePose) and a debris park (parkPose).
                        #   Babylon-free
    RagdollSystem.ts    # Corpses under that engine. One refusal left (past the
                        #   fog wall); a full pool evicts its oldest. Cannot
                        #   tell a dead bot from the player's stand-in. No
                        #   node: each rig joint is posed off its bone's pose
                        #   array (Joint.pose), a frozen corpse off the slot's
                        #   copy, which the sink lowers
    DebrisSystem.ts     # Glass shards under it. A burst is CUT from the pane's
                        #   own face along the cracks a round put in it; refuses
                        #   past its own apparent-size gate, and evicts only a
                        #   burst that has already landed. No mesh: each shard
                        #   a PosedPiece our renderer draws, its vertices
                        #   handed over on every cut (onCut, X4.4c), its
                        #   normals src/geometry/'s computeNormalsInto (X6.1g)
    BlastDebrisSystem.ts# The two blast layers that outlive the fire, and the
                        #   THIRD Havok client: the rubble a detonation throws —
                        #   keyed on what it went off ON, so a crater turns up
                        #   that map's own subsoil or pale stone — and the
                        #   scorch it leaves, a decal that MULTIPLIES the ground
                        #   rather than painting a colour onto it. A chunk's
                        #   size and shape are decided at construction, so a
                        #   burst never touches the WASM heap. No chunk mesh
                        #   (a PosedPiece our renderer draws, X4.4c, its box
                        #   src/geometry/'s createBox since X6.1g); no scorch
                        #   mesh either since X4.6e (a fade of its kit, its map
                        #   a canvas painted here, ours since X5.4d)
    glassFracture.ts    # The crack pattern itself: radials out of the hole,
                        #   concentrics across them, clipped to the frame. Pure
                        #   arithmetic — no Babylon, no state
    RotorWash.ts        # What a helicopter does to the surface when it comes
                        #   down: a skirt of the explosions' own billows round
                        #   each rotor, in dust or in SPRAY as the surface
                        #   says, how hard being `Vehicle.washTo`'s — asked a
                        #   SECOND time over water, with the surface as its
                        #   floor. A bank that rolls and streaks racing out from
                        #   under it, posed here and drawn by BlastDraw's
                        #   `WASH`; the two paints mixed off the map's floor,
                        #   foam, smoke and light. Publishes the SITES the
                        #   water's shader draws its hole and rings from. FADES
                        #   with its hull, holds with the world. Client only
    DeathCam.ts         # The player's own death — a stand-in rig, filed and
                        #   drawn as any body; the only occlusion pick outside
                        #   combat
    VehicleSystem.ts    # The armour on the field: one hull per hardstanding, the
                        #   wreck clock and the respawn clock (two, so a side can
                        #   never field both), which hull a boarder may get
                        #   into, and where a dismount lands. Owns
                        #   no player and no AI — `update` asks a `VehicleOrders`
                        #   four questions per hull: who is at the sticks, who
                        #   is on the cupola gun, and which of the two somebody
                        #   ELSE is deciding. `Game`/`SimCore` are
                        #   the only things that can answer. A `predicted` fleet
                        #   is a netplay client's: both clocks stand down.
                        #   Simulation only: src/math, no scene, no materials
    VehicleCamera.ts    # The view from twelve metres behind a hull: its own yaw
                        #   and pitch, its occlusion pull-in, and the gun's kick.
                        #   `DeathCam`'s shape — it produces an eye and a look
                        #   and `Game` hands both to CameraSystem.place. `aim`
                        #   and `place` straddle the world step on purpose
    VehicleCrew.ts      # The bots that crew: which body is in which SEAT of
                        #   which hull, and what it asks of the thing in its
                        #   hands. TWO per hull — a driver and a gunner, two
                        #   brains with two target sets, the gunner seeing
                        #   INFANTRY only and firing in bursts because a
                        #   machine gun cannot hurt armour. A crewed bot leaves
                        #   `Bot`'s FSM entirely (`BattleSystem.aside`) and
                        #   keeps its life, its position and its squad's order.
                        #   Steers on the body flow field for a BEARING and on
                        #   `Vehicle.rideableAt` for what is a wall; a PILOT is
                        #   that sentence one axis up (crewPilot.ts). `evict`
                        #   is what stops the AI holding a side's only armour
    crewPilot.ts        # The bot at the sticks of a hull that flies: a bearing
                        #   off the same flow field (`route`, both seats ask
                        #   it) and a HEIGHT off `Vehicle.aloftAt`, out of one
                        #   fan walk. Answers an obstacle by climbing before it
                        #   answers by turning; holds its heading at a rate.
                        #   No state of its own — it lives on the `Crew`
    AimAssistSystem.ts  # Gamepad-only: outer bubble slows the stick, inner one
                        #   rotates. Bounded by the player's own turn rate
    LightingSystem.ts   # Dynamic point lights: fixtures, flashes, lamps. A
                        #   light is FAST (its bounce re-traced every frame)
                        #   or slow (averaged) — see GiVolume
    GiVolume.ts         # The irradiance volume: bounce light, sky occlusion
                        #   and lamps that stop at walls. A camera-centred,
                        #   toroidally scrolled window of probes traced in
                        #   compute against the colliders; its GPU half's
                        #   seven 3D textures our frame binds, always (none
                        #   in a Babylon material). No draw calls.
                        #   Same ray set every update, so a still scene
                        #   converges to a fixed point instead of crawling.
                        #   Its CPU HALF (the window, the lights, the lamps'
                        #   and the flames' channels, the hull slots, the
                        #   params, the schedule): `update`
                        #   ARMS a dispatch its GPU half, render/GiCompute.ts,
                        #   records (X5.1b). Babylon's materials' GI-off set
                        #   (the map editor's) draws nothing since X5.3c
    AmbienceSystem.ts   # Where the world makes a noise on its own: the emitter
                        #   registry MapBuilder fills, and the nearest-first
                        #   ranking that spends CONFIG.audio.ambience.maxVoices
                        #   on it. LightingSystem's problem in a different
                        #   currency. An emitter is a PLACE or a RUN of them
                        #   scored on whichever is nearest — a fire is a point
                        #   and a shore is a line — and its INDEX is the key
                        #   Sfx holds a graph on, so add()/addRun() only append
                        #   and clear() is the only thing that renumbers
    ShadowSystem.ts     # Moon shadow maps (stepped) + blob shadows (fades our
                        #   renderer draws since X4.6e, no mesh). The STATIC
                        #   world's casters in two cascades (near + far),
                        #   re-rendered only when the snapped focus moves;
                        #   the four world maps OUR renderer's
                        #   (render/WorldShadows) in every state, on every
                        #   rung, the lit 1x1 until the first map hands them
                        #   their casters. No Babylon light or generator since
                        #   X5.3d: a map's light is a plain pair (MapLight)
    BodyShadows.ts      # The BODIES' shadow map: soldiers and hulls and nothing
                        #   static, re-rendered every frame, its own tighter
                        #   window (4.7 cm texels against the world's 5.4).
                        #   Every proxy is an instance of ONE unit box — a
                        #   soldier is RAGDOLL_BONES, a hull is its collider —
                        #   so the pass is one draw whatever the roster. Back
                        #   faces only, or a body is drawn inside its own
                        #   caster. Read by celShadow and by the volumetric
                        #   march, which is what makes a soldier cut a beam.
                        #   Decides everything and draws nothing: the map is
                        #   OUR renderer's in every state (render/BodyShadowMap,
                        #   X4.1c), no Babylon light, generator or mesh
    LocalShadows.ts     # The LAMPS' shadows: one depth atlas, six cube-face
                        #   tiles per point light and one per spot, reached by
                        #   every cel/grass/water material through ONE binding.
                        #   A fixture's world meshes are baked once into a
                        #   static tile; bodies, hulls and every MOVING light's
                        #   colliders are box proxies redrawn each frame in one
                        #   draw. The vertex stage maps each face into its own
                        #   tile, so one pass fills many. Decides everything
                        #   and draws nothing: the atlas is OUR renderer's
                        #   (render/LampAtlas), handed the frame's AtlasWork,
                        #   none until the first map hands it its casters
                        #   (Babylon's render target, programs and proxy mesh
                        #   went at X5.3d)
    LightningStrikes.ts # When lightning strikes, from where, how bright: a
                        #   seeded SCHEDULE read off a clock (the authority's
                        #   in a match; offline its own, which holds with the
                        #   world), never a timer. Owns the map's flash colour.
                        #   Game spends the flash
                        #   on its own key term and shadow map (drawn once per
                        #   strike), the sky and the volume's sky fill; onStrike
                        #   is the thunder
    ReflectionSystem.ts # The world as glass sees it: one cube per GLAZED
                        #   BLOCK (one per water body too), baked from the map's
                        #   own geometry per install with the blocks it serves
                        #   left out (exclusionOf, as numbers for the cull),
                        #   and the box the shader parallax-corrects the
                        #   mirrored ray against. Decides every probe; OUR
                        #   renderer draws the bake (render/ProbeBake, its own
                        #   queue, a budget of PROBES a frame, spent under the
                        #   loading card) — the only bake since X3.7c, which
                        #   deleted Babylon's ReflectionProbes. Owns the
                        #   DEFAULT cube, one of ours nothing bakes, bound at a
                        #   strength of 0 (no wrapped view of it since X5.3d);
                        #   a round whose world failed bakes nothing. Points a
                        #   round's glazing at its probe's recipe and cube
                        #   (X4.6e)
    shelterMap.ts       # The roof over each metre of a map, which falling snow
                        #   is kept out from under
    Atmosphere.ts       # The ash field: DECIDES its box, colours, rate, lives
                        #   and blend on a ParticleField of ours, rebuilt to the
                        #   capacity the map's density needs; the mote texture
                        #   (a canvas, ours since X5.4d). render/ParticleDraw.ts
                        #   steps and draws it (X4.7c). No CPU fallback
    Sky.ts              # The sky over a map, stood from its SkySpec: every value
                        #   render/StormSkyDraw.ts draws it with, the wind's clock
                        #   (the authority's in a server's match), the camera, and
                        #   cloudShadowMap, the texture its shadow is drawn into
    WorldCulling.ts     # How much of the map the frame's own mesh walk was
                        #   offered, and what our renderer's culls are handed
                        #   in its place. Replaced scene.getActiveMeshCandidates
                        #   until the scene stopped rendering (X5.4f: the
                        #   candidate list retired) and writes NOTHING onto a mesh, which is what leaves
                        #   every ray, the shadow map, every cube probe and
                        #   every sweep unable to tell it ran. No collider
                        #   is a mesh (X5.3e), a mesh carrying metadata.block
                        #   is one inside the map's fogEnd, everything else
                        #   always is; what our renderer draws is no mesh
                        #   (X3.7b; nothing is since X6.1g, and nothing is
                        #   filed), and a world FIRE is drawn while its
                        #   block's cell is offered (offersBlock, snapshotted
                        #   where the list is built, X4.4d). A cell's box is grown from every RECORD
                        #   filed under its block
                        #   (SurfaceRecord.bounds, X3.7a), a filed surface's size
                        #   gate reads its record's sphere; reachGate states
                        #   the reach and the size gate as numbers for the GPU
                        #   cull, reachBoxOf the box by the BLOCK (the
                        #   landform's NO_REACH, null for a block no cell grew
                        #   for; the handover fails the world on it — setMap's
                        #   own refusal of meshes and records that disagree
                        #   went with the meshes, X6.1g). A pooled BODY is no mesh
                        #   (X4.1d): measured once a frame and answered by
                        #   index (drawsBody), which the drawing reads, and
                        #   with how much of it is drawn (bodyFade, X4.1e):
                        #   the lesser of a ramp short of bodyDrawDistance
                        #   (setBodyDrawDistance) and one above the size gate.
                        #   A HULL's segment (X4.2b) is asked the size gate
                        #   alone, one by one (keepsSphere), and a hull's whole
                        #   measure the detail tier's swap (keepsDetail,
                        #   X4.2c) and how much of it is drawn (hullFade,
                        #   X4.2d: a ramp over the last tenth of the map's
                        #   hullDrawDistance, setHullDrawDistance), all off for
                        #   the warm-up
    BlockHandover.ts    # The map's world as OUR renderer draws it, in every
                        #   pass of every build, with NO
                        #   fallback (BABYLON_EXIT.md X3.3-X3.7b): every block
                        #   surface, the landform (WorldSurface.landform) and
                        #   the emissive palette are OURS at the build
                        #   (BuildOptions.onSurface answers true: none of
                        #   them is made a mesh), on a verdict asked of the
                        #   surface's RECORD (X3.7a), handed to
                        #   render/WorldBlocks and cut at install against the
                        #   cells by their blocks; every FIRE (X4.4d) taken
                        #   for render/FlameDraw.ts, refused if not block
                        #   merged at identity or if it casts, handed over at
                        #   install in birth order with its record's block and
                        #   sphere (fires). Every CASTER held — ours in its
                        #   group, the palette in its own (the held-caster
                        #   layer went at X4.4d, reached by no build) — and
                        #   handed to the world's maps and the lamps' atlas together on
                        #   every rung; the world to the bake (PASS_PROBE,
                        #   fires left out); the palette's main pass ours
                        #   whenever there is one and its mask to WorldGlow,
                        #   noGlow read PER SURFACE (a group of its own,
                        #   LIGHT_SOURCE kept). Each pass is handed its world
                        #   WITH the install's failure (failFor), which it
                        #   tells of whatever it cannot draw — no pass latches
                        #   a loss (X3.7c).
                        #   A surface it cannot hold is REFUSED at the
                        #   install (and thrown after it in DEV) — no mesh is
                        #   made of it instead (X6.1g) — and every
                        #   former handback — a block no cell grew for, a
                        #   failed group or cull, a cut past the limits, a
                        #   refused pass, a pass of ours that cannot draw what
                        #   it was handed — fails the world once
                        #   (Game.worldFailed), with the install's
                        #   WorldOwner (latched at install: a stale one is
                        #   ignored). The
                        #   scatter's field (BuildOptions.onScatter) added as
                        #   instances at install, its pieces cut out of the
                        #   blocks (X3.4b). Reads no node per frame
    WaterSystem.ts      # Water surfaces from map WaterRects; bakes their bed depth
                        #   and stands the one wave GRID under the eye (`follow`,
                        #   pushed from `tick` in every state). `setWash` is the
                        #   rotor sites, pushed from `tick` and not from the
                        #   camera tail — see it for why. Hands its mirrors'
                        #   sites to the reflection bake, once a build, and hands
                        #   each body the cube it is handed back. Its PICTURE is
                        #   render/WaterDraw.ts (X4.6d): no mesh, no material,
                        #   and the values plain arrays; the foam mask ours
                        #   (TextureMaker.image, X5.4d), the page's pending
                        #   data (Game.pending, X6.1h) while it decodes
    GrassSystem.ts      # The grass field stood around the EYE: patches of
                        #   blade seeds chosen per frame in view (`follow`,
                        #   pushed from `tick` in every state), each drawn from
                        #   the smallest prefix run that holds the blades it
                        #   keeps, and the TURF sheet under them. Cost is what
                        #   is in view, never the map's grass area. Plain arrays:
                        #   render/GrassDraw.ts draws them (X4.6c)
  dev/                  # Dev-only tools that are not the viewer. Same rule:
    mixer/              #   dynamically imported, never on the static graph
      index.ts          #   The F4 audio mixer: a slider per family and per
                        #     sound, live, over a round that carries on
                        #     underneath. Owns the collapse state, the
                        #     auditions, and mute/solo — which are per TIER,
                        #     and the PANEL's rather than the file's
      source.ts         #   Reads config/mix.ts off /__layout, patches the
                        #     value lines inside each table's own block, posts
                        #     it back. Refuses rather than writing partially
      mixer.css         #   Imported by index.ts so it rides the same chunk
  viewer/               # Dev-only MAP VIEWER (F2, BABYLON_EXIT.md X5.3b): a LID
                        #   over a round. Dynamically imported (Game.toggleViewer,
                        #   the mixer's gate) — never statically imported from
                        #   anywhere
    index.ts            #   The session: what it borrows (the round's camera and
                        #   map), the findings, the toggles, and putting back the
                        #   camera's pose and the map's own environment
    ViewerCamera.ts     #   Free-fly drive of CameraSystem's camera (ours,
                        #     X6.1f): the map editor's camera on src/math vectors
    ViewerPanel.ts      #   The panel: readout, plan, toggles, findings, help
    viewer.css          #   Imported by ViewerPanel so it rides the dynamic
                        #   chunk. Never link it from HTML
    ViewerPlan.ts       #   The overlays as a 2D PLAN: planFromWorld + paintPlan,
                        #     the nav buckets at a pixel a cell, the marks and
                        #     the camera; a click warps it. No draw, no pipeline
    navPlan.ts          #   navOverlay's classification without its draw (per
                        #     surface, per cell by layer) and the flow fields it
                        #     sweeps on the standing graph on demand
    marks.ts            #   The proxies' shapes without their meshes: flags at
                        #     their true radius, spawns, water/grass, scatter
    validate.ts         #   The map editor's checks, moved (src/math's
                        #     Vector3): docs/world.md, "Looking at a map"
    workLight.ts        #   Brightened EnvironmentSpec for looking at a night map
    tuning.ts           #   Tool constants (NOT src/config/ — not gameplay)
  world/
    layout.ts           # Placement/ScatterSpec/Heightfield/MapLayout — the
                        #   map-data vocabulary, map-agnostic. The floor is
                        #   NOT a field on MapLayout: see MapDef.heights
    TerrainField.ts     # The floor's height and the ONLY place that knows it:
                        #   heightAt() + per-block GeometryBuffer + terrainSlab(),
                        #   terrainRibbon()/terrainFan() for a PATH road's strip
                        #   and junction patch, and the BORDERLAND past the
                        #   authored grid on a map whose boundary is open. Also
                        #   how far in from open ground a road's vertex is
                        #   (`ROAD_RIM`), which its rim is cut by
    Ridge.ts            # The valley rim, in two forms — an escarpment and the
                        #   downs — and, on a `rolling` downs, the summits,
                        #   knolls and the woods sown on it. Shape only, as
                        #   GeometryBuffers: no collider, no Babylon, nothing
                        #   inside the boundary it is handed
    leash.ts            # What stops a player leaving a map that has no wall:
                        #   one clock per body, and the verdict it reaches.
                        #   Pure — the caller does the killing, which is
                        #   SimCore offline and in a match; the page only runs
                        #   the clock to draw the countdown
    roads.ts            # The road FOOTPRINT — rectangles, plus the convex
                        #   pieces a path resolves to — and the two questions
                        #   it answers: is this ground PAVED, and where two
                        #   cross, which one IS the ground (ROAD_RANK — dirt
                        #   under cobble under asphalt, 2 mm apart). A
                        #   road still stops no round and no body — what it
                        #   rejects is something ROOTED sown on it, which is
                        #   trees and scrub (PropBody.rooted) and every blade
                        #   of grass. `pieceCorners` is the inverse of how a
                        #   piece is stored, for the one reader that has to
                        #   DRAW a carriageway rather than test a point in one
    roadPaths.ts        # A road laid along a PATH: its corners drawn as arcs
                        #   (bendPath, which the map generators import) and
                        #   the network's JUNCTIONS found and resolved — an end
                        #   on another road, ends on each other, a crossing —
                        #   into cuts and filleted patches. Pure; the client
                        #   and the authority resolve the same one
    grassMask.ts        # Where grass grows, baked once per map into one
                        #   RGBA8 grid: the ground's height, density, height
                        #   multiplier and the WET bit. Owns the refusals (a
                        #   road, a collider, a structure's drawn part on the
                        #   ground, water makes reeds) and the
                        #   field's frayed EDGE, and the per-patch summary the
                        #   GrassSystem culls with. Pure — no scene
    scatterVariants.ts  # ScatterVariants — each scatter kind built 16 times a
                        #   build off streams of its own, in the prop's own
                        #   frame; which one a placement wears (a hash, never
                        #   a draw); a placement's parts cloned off it, and its
                        #   matrix and its region's origin recorded; the FIELD
                        #   our renderer draws the scatter from, a set of
                        #   instances per worn variant, each placement with the
                        #   block its copy is merged into (ScatterSet.blocks,
                        #   its REGION's, on merge.ts' lattice)
    rng.ts              # mulberry32 — the seeded PRNG world-building uses,
                        #   and the map generators' too: Node loads it by type
                        #   stripping through scripts/lib/mapgen.mjs, the
                        #   helpers the seven generate-<map>.mjs share
    MapBuilder.ts       # Builds the map; merges visuals, records colliders as
                        #   DATA (colliderBoxes, rayGroups, boxGroups,
                        #   terrainGeometry; no collider mesh since X5.3e).
                        #   build() is a list of phases, one method each. The
                        #   floor, the rim and every part are WorldSurfaces;
                        #   the merges and the vertex bake run on those, and
                        #   bake() hands each to our renderer once
                        #   (worldRecords, BuildOptions.onSurface; no mesh of
                        #   any since X6.1g) and keeps the record of every one
                        #   as GameMap.world
    mapTypes.ts         # GameMap, WorldBox, WorldPane, PaneGroup, the layout's
                        #   flag/spawn/water/grass shapes and ItemRef (a piece's
                        #   layout item).
                        #   Types only, and no Babylon type (no mesh field
                        #   since X6.1g); MapBuilder re-exports every one
    merge.ts            # The visual merges, on WorldSurfaces: mergeByMaterial,
                        #   then BlockMerge and PaneBlocks per map block (one
                        #   key, one metadata.block — blockOf, on the lattice
                        #   blockCell states, which the scatter's field files
                        #   placements under too); the palette slot through
                        #   CelShader's writePaletteIndex; mergeSurfaces, the one
                        #   2+ merge, carrying the piece ranges. Nothing in it
                        #   touches the device
    blocks.ts           # BLOCK_SIZE, and nothing else: the merge block of a map
                        #   that states none, and the fixed LOCALITY unit of the
                        #   physics buckets and the pane index. Imports
                        #   nothing, so the server reads it without MapBuilder
    worldGeometry.ts    # The world's geometry as a record: WorldSurface (a
                        #   Part, its block, whether it is the LANDFORM our
                        #   renderer draws ahead of the alpha-tested list, its
                        #   piece ranges, whether its positions stay writable,
                        #   and its BIRTH — the scene order its mesh was made
                        #   in),
                        #   PaneSurfaceGroup, SurfaceRecord / WorldGeometry
                        #   (GameMap.world: everything kept but the arrays,
                        #   which releaseArrays drops at upload — through the
                        #   DEV SurfaceSink merge:hash reads them by — since
                        #   X3.7a the world BOUNDS, boundsOf, Babylon's
                        #   bounding info step for step; `visual`, its mesh
                        #   in GameMap.visuals, X3.7b to X6.1g), and admission
                        #   (admitStructure / admitProp), the one door a part
                        #   enters the merge by, refusing a shared array in DEV.
                        #   The PIECE id (a layout item) and its ranges'
                        #   arithmetic: concatPieces, assertPieces (DEV)
    RayWorld.ts         # The segment query every ray in the game asks, off the
                        #   collider boxes, the strut groups and the terrain
                        #   rather than off scene.meshes. castBody / castRound /
                        #   blocked, bodyNear (a body sweep's candidates,
                        #   ranked from boxGroups on both sides — the client's
                        #   collider-mesh order while they were meshes — hulls
                        #   last), the grid behind them, and the hulls, which
                        #   are the one solid thing that moves. It is what
                        #   retired scene.pickWithRay at all eight sites
    ellipsoidSweep.ts   # The swept ellipsoid every body moves by: Babylon's
                        #   moveWithCollisions (collider + retry loop) ported
                        #   operation for operation, against each WorldBox's
                        #   twelve triangles instead of a mesh's. Back faces
                        #   tested, ties to the first found. Bit-identical to
                        #   Babylon (scripts/sweep-check.mjs). Apache-2.0 notice
    CollisionField.ts   # How a body MOVES: the one sweep the player, a driven
                        #   hull and a coasting wreck go through, on both sides.
                        #   move / moveBody (null-safe) / sweepFrom (oracle)
                        #   gather RayWorld.bodyNear, run ellipsoidSweep, CHECK
                        #   the list against the path the centre took
                        #   (re-gather, then the whole map), and keep Babylon's
                        #   1 mm write-back. Answers with what the sweep found
                        #   and the walls it met (SweepFound), for Momentum. No geometry, no index, no mesh;
                        #   hulls and broken glass arrive through RayWorld
    surfaceKinds.ts     # What a paint colour is a colour OF (plaster, timber,
                        #   stone…), which says which painted marks lie on it, and what a
                        #   coat was laid on, which shows where it has broken
    paintTiles.ts       # Those marks: one tile a kind, painted with a brush and
                        #   a pen on a canvas
    paintLayout.ts      # Where each lies: every world vertex's place on its
                        #   tile, in metres, written into `uv` after the merge; and
                        #   which WALL with relief it is on
    wallRuns.ts         # WallBook: every such wall by its number, and where
                        #   water runs down it — off the ends of a sill, a hood,
                        #   a spout, and from its eave — found in the finished
                        #   geometry and packed into the table the shader reads;
                        #   and where soot goes up it, over a fire
    burning.ts          # Which of a structure's parts burn, by the colour they
                        #   are drawn in, for the soot above
    snowMark.ts         # What the blue channel says of a level face on a map with
                        #   snow: open to the sky, or roofed
    vertexShading.ts    # The world's baked vertex-colour buffer, written after
                        #   every merge and before the upload: AO in the ALPHA,
                        #   the world mark in the GREEN, the wind's sway weight
                        #   in the RED, the wear ramp in the BLUE. A pure core
                        #   over one surface's arrays (shadeVertices) and the
                        #   walk over the record's parts (bakeVertexShading)
    sway.ts             # Which foliage the wind moves and how much of it moves
                        #   at a given height. Marks, layers, the weight ramp
    flame.ts            # An open fire's geometry — sheets stood on their
                        #   roots, embers, a bounds marker — in one
                        #   GeometryBuffer, and the uv vocabulary
                        #   shaders/wgsl/flame.ts decodes (FirePatch's too).
                        #   flamePart for the kit's Build.flame
    kit/coals.ts        # What a fire burns ON: coalBed (a heap of lumps, the
                        #   heat between them) and charredLog. Drawing only
    parts.ts            # Part — what the kit, the props and the models
                        #   build: a GeometryBuffer, a transform, a material,
                        #   metadata, a parent (a Part or a PartNode, a build
                        #   frame that draws nothing) — flattenParts (the links
                        #   composed at emit time, Babylon's setParent(null)
                        #   step for step: detachPart), mergeParts and
                        #   bakePartTransform (MergeMeshes and
                        #   bakeCurrentTransformIntoVertices, for the models),
                        #   worldRecords for the world's surfaces (walked in
                        #   BIRTH order, each handed to our renderer through
                        #   onSurface — false is a refusal — its record taken
                        #   and its arrays released; no mesh: drawnMesh,
                        #   vertexDataOf and the adapter went at X6.1g) and
                        #   plainGeometryOf (the floor's positions and indices
                        #   for PhysicsWorld). No Babylon. Colliders are NOT
                        #   parts, nor meshes
    BuildingKit.ts      # Facade: shared types + BUILDERS registry
    kit/core.ts         #   Build accumulator (box/wall/guard/flight/...),
                        #   palette, builder contract (handed the factory
                        #   and no scene, X6.1d), and the forest's
                        #   drawing words (limb/rope/slab/fern/curtain) the
                        #   jungle ruin, the temple and the manor grow from;
                        #   `StoneBatch` and `Mesher`, one surface per colour
    kit/palmHead.ts     #   palmHead: the jungle tree's crown on a trunk growing
                        #   out of a building (the temple's, the jungle ruin's)
    kit/buildings/      #   the big enterable and landmark buildings: one file
                        #   per builder, and one per set of drawing words
      index.ts          #   The set's header and barrel
      village.ts        #   The elevations' members (offFace, casement,
                        #   doorway, framing, boardUp), the lamplit colours, and
                        #   the thatch/slate pitches and weatherboard the houses
                        #   share. Visual only
      rubble.ts         #   The burnt cottage's words: coursed rubble over a
                        #   set-back core, ashlar, wall heads, heap, ivy
      gothic.ts         #   The chapel's words: face points and polygons, the
                        #   pointed arch, the lancet, the buttress, the spire's
                        #   pyramid, and `inside`, which the stilt hut borrows
      render.ts         #   The jungle ruin's words: render over brick, spalls,
                        #   wall heads, toothing, quoins
      cottage.ts        #   buildCottage — the thatched timber-framed house
      townhouse.ts      #   buildTownhouse — jettied, slate, brick stack; its
                        #   header owns the masses-carry-the-colliders rule
      tavern.ts         #   buildTavern — the coaching inn, floored and furnished
      smithy.ts         #   buildSmithy — the open stone shop and its forge
      ruin.ts           #   buildRuin — the stone cottage that burnt
      watchtower.ts     #   buildWatchtower — the timber lookout and its ramp
      chapel.ts         #   buildChapel — the parish church, tower and spire
      barn.ts           #   buildBarn — the open barn and its ramped hayloft
      mill.ts           #   buildMill — stone under weatherboard under slate
      boathouse.ts      #   buildBoathouse — the tarred shed on piles
      gatehouse.ts      #   buildGatehouse — the home-spawn arch
      stiltHut.ts       #   buildStiltHut — Greyfen's dwelling on its platform
      jungleRuin.ts     #   buildJungleRuin — the house the forest took back
      manor.ts          #   buildJungleManor — the two-storey colonial house
                        #   with the wrap-around gallery, the kit's largest
    kit/structures/     #   small standalone structures and cover: a file per
                        #   builder big enough to argue for itself
      index.ts          #   The set's header and barrel: the cover heights a
                        #   layout picks from, and a ROUND prop's collider sized
                        #   off its silhouette rather than its circumdiameter
      small.ts          #   fence, stoneWall, haystack, lamp, crates, shrine
                        #   — a few dozen lines apiece
      trough.ts         #   buildTrough — the stone cattle trough and its
                        #   hitching rail
      cartParts.ts      #   reframe/about, and the cart's wheel, sack, fork and
                        #   cask; the stall borrows the sack and reframe
      templeStone.ts    #   The temple ruin's sandstone and laterite, and its
                        #   words: flat, courses, hang, moss, fallen, devata
      well.ts           #   buildWell — the draw-well and its head frame
      stall.ts          #   buildStall — the market stall and its wares
      bridge.ts         #   buildBridge — the pile-and-stringer footbridge
      trestleBridge.ts  #   buildTrestleBridge — the trestle and its approaches
      templeRuin.ts     #   buildTempleRuin — the stepped platform; carries the
                        #   per-cell nav budget table docs/bots.md points at
      cart.ts           #   buildCart — the farm wagon, whole or ruined
      woodpile.ts       #   buildWoodpile — a cord of split firewood
      shed.ts           #   buildShed — the boarded pent shed
      kiln.ts           #   buildKiln — the brick bottle kiln
    kit/terrain.ts      #   terrace, ramp, road (and a cobbled street's kerb
                        #   course), jetty, boardwalk, stairs
    kit/mining/         #   the mining-town set: oreMill.ts, a mill stepping
                        #   down a hill in five tiers with a flag's hall in it
                        #   (its plan and colliders), drawn in boards.ts (a
                        #   painted timber building's words: boards, windows,
                        #   doors, roofs and their snow, rails) and
                        #   millMachines.ts (bins, crushers, ball mills, tables);
                        #   minerHouse.ts, a solid company house with a porch;
                        #   barrack.ts, a mess room under a bunk room, enterable;
                        #   mineChurch.ts, a wooden church with a gallery over its
                        #   door, and churchBell.ts, its bell tower standing apart;
                        #   walls.ts, a boarded wall declared and drawn in one;
                        #   icebreaker.ts, a research ship beset in the ice, a flag
                        #   on her helicopter pad, with shipHull.ts, her lines and
                        #   plating, and shipParts.ts, her fittings and furniture;
                        #   snowcat.ts, a tracked carrier in two cars and the
                        #   sledges it hauls;
                        #   iceRidge.ts, slabs of fjord ice gone up on edge;
                        #   wharf.ts, a timber quay on piles over the ice, its
                        #   cargo and dockCrane.ts, the crane on it; quayShed.ts,
                        #   the goods shed behind; fuelTanks.ts; and goods.ts,
                        #   sacks and racks;
                        #   mineHead.ts, a headframe with its gantry and station,
                        #   windingHouse.ts, the engine house behind it, and
                        #   tramway.ts, the ropeway down to the mill;
                        #   terraceWall.ts, the retaining wall over a step the
                        #   floor makes
    kit/harbour/        #   the volcanic-coast set, and the only one in the kit
                        #   built for a map that already shipped: one file per
                        #   building, the three small waterfront pieces together
      index.ts          #   The set's header and barrel: why a place is the
                        #   buildings that place would have built, the three
                        #   materials the whole set is made of, and why nothing
                        #   tall in it is climbable but the smelter's deck
      shared.ts         #   What more than one building is drawn with: `bar`,
                        #   `splitRun`, the tarred lapped boarding and the
                        #   window cut into it, `NET_PAINTS`, `TRANSLUCENCY`
      smelter.ts        #   buildSmelter — the tree's one LANDMARK: a hollow
                        #   ore hall with an arch armour drives through, a
                        #   furnace block carrying the light, a 40 m stack and a
                        #   walked charging deck one flight up. Its header owns
                        #   why a landmark has to be worth walking INTO
      lighthouse.ts     #   buildLighthouse — the rock tower, its lantern and
                        #   the keeper's cottage
      crane.ts          #   buildHarbourCrane — the quay crane and its winch house
      netLoft.ts        #   buildNetLoft — the tarred loft on basalt piers
      small.ts          #   buildFishRack, buildCareenedHull, buildSaltPan
    kit/japan/          #   the temple-town set, built for Kurenai: one file
                        #   per builder, and one per word two builders share
      index.ts          #   The set's header and barrel: why it is a set, the
                        #   curved roof's argument, and the rules it adds to
                        #   the kit contract — vermilion on the sacred and the
                        #   crossed alone, walked-first collider order, nothing
                        #   tall climbable
      palette.ts        #   The five materials and the one accent, the paper's
                        #   glows, and the two fallen-leaf colours
      roof.ts           #   The kit's one CURVED ROOF: `curvedRoof`
                        #   (rings from eave to ridge on a power curve, corners
                        #   swept up, a closed solid) and `roofHeight`
      lapidary.ts       #   `Lapidary`, the mason the toro, the stone pagoda,
                        #   the bell tower and the bridge carve with
      joinery.ts        #   `Joinery`, the carpentry under a tiled hip the
                        #   temple gate and the bell tower build with
      torii.ts          #   buildTorii — the myōjin gate and the votive gate
      toro.ts           #   buildToro — the Kasuga stone lantern
      stonePagoda.ts    #   buildStonePagoda — the granite gojū-sekitō
      machiya.ts        #   buildMachiya — the lattice-fronted townhouse, in
                        #   the three lattices a street really had
      minka.ts          #   buildMinka — the thatched farmhouse
      kura.ts           #   buildKura — the storehouse, and `KURA_CRESTS`, the
                        #   merchant's marks two other noren borrow
      teahouse.ts       #   buildTeahouse — the sukiya teahouse on its engawa
      templeHall.ts     #   buildTempleHall — the hondō
      pagoda.ts         #   buildPagoda — the painted five-storey landmark
      templeGate.ts     #   buildTempleGate — the shikyakumon, and `TERA`
      bellTower.ts      #   buildBellTower — the shōrō
      gardenWall.ts     #   buildGardenWall — the tsuijibei
      archBridge.ts     #   buildArchBridge — the vermilion taikobashi
    kit/city/           #   the downtown set, built for Coldharbour, and the
                        #   first builders that stack WALKED floors: one file
                        #   per building, the street furniture together
      index.ts          #   The set's header and barrel: the four rules
                        #   stacking floors makes necessary, what each of the
                        #   five buildings is FOR, the collider budget an
                        #   enterable one is spending, the glass, and the
                        #   light budget
      shared.ts         #   What a stacked building is measured by: STOREY,
                        #   SLAB, GRADE, LANDING, DOORWAY, `levelY`, and
                        #   `laneFlight`, the stair lane the office and the
                        #   shophouse climb on
      tower.ts          #   buildTower — the solid stock of the skyline, its
                        #   curtain-wall and brick skins, and `towerRoll`. Its
                        #   header owns the opposite budget: what a building
                        #   nobody may enter can be given without a fourth
                        #   collider
      office.ts         #   buildOffice — the plate you fight across
      shophouse.ts      #   buildShophouse — a shop with flats over it
      parkade.ts        #   buildParkade — three open decks
      depot.ts          #   buildDepot — the goods shed and its gallery
      planter.ts        #   buildPlanter — the precast council trough
      street.ts         #   buildQuay, buildStreetLight
      barrier.ts        #   buildBarrier — precast jersey units, pinned
      car.ts            #   buildCar — the parked seventies saloon, a lofted body
      monument.ts       #   buildMonument — the war memorial
    kit/desert/         #   the desert-town set, and the first vernacular here
                        #   whose ROOF is walked, which is what it exists for: a
                        #   flat roof is a second storey of ground and a parapet
                        #   is the cover on it. One file per building, the runs
                        #   and the furniture together
      index.ts          #   The set's header and barrel: the STAIR LANE every
                        #   climbed building in it is built around, the
                        #   collider ORDER the nav grid's silent overflow makes
                        #   load-bearing, and the ten-colour palette's argument
      shared.ts         #   What a building is measured and dressed by: the
                        #   palette, T, PLINTH, SLAB, STOREY, the lane, PARAPET,
                        #   GRADE, `laneFlight` and `assertClimbable`,
                        #   `clothHash` and `drape`, the parapets, `windowRow`
      lay.ts            #   What the detailed ones are drawn with: `Lay` (one
                        #   batch a colour), the elevation's outlines, the arch
                        #   ring, the star, square kufic, the blind bay, the
                        #   merlons, a parapet's pierced `triangles`, the
                        #   pocks, a pasted `poster` and the round solids, a
                        #   dome's `domeProfile` laid in `courses`, the socle,
                        #   the dog-tooth cornice, `spall` over a `Bond`
                        #   (brick, or the kiosk's block), `blob`, a `ragged`
                        #   outline, `spout` and its `streak`, a `lobe` on a
                        #   level surface, and `log`/`eye`/`rod` for round and
                        #   square members on any axis
      fittings.ts       #   a house's HARDWARE as `Fitting`s — door, window
                        #   joinery, spout, meter, tank, dish, aerial, cooler —
                        #   each a drawing of its kind and variant alone in a
                        #   frame (an instance transform), laid by `fit`
      adobe.ts          #   buildAdobeHouse — the courtyard house, nine in ten:
                        #   masonry drawn here, its hardware as fittings
      shellBlock.ts     #   buildShellBlock — the shelled RC apartment block,
                        #   its shops, rooms, two-lane stairwell, last
                        #   lamps and sheared corner
      mosque.ts         #   buildMosque, buildMinaret — the domed hall, its
                        #   arcaded portico and tiled kufic, and the banded
                        #   minaret nobody climbs
      souk.ts           #   buildSouk — the market hall with a walked roof:
                        #   bracketed piers, a pole-and-mat ceiling, the
                        #   trade on its floor, framed awnings, a blind back
      windTower.ts      #   buildWindTower — the merchant's house with a barjeel
                        #   on its deck: a shanasheel over the door, grilled
                        #   and shuttered windows, a pierced parapet
      caravanserai.ts   #   buildCaravanserai — the khan: a portal between two
                        #   towers, a paved court with a well, arcaded ranges
                        #   and a walked terrace; and `arcade`, its inner walls
      hammam.ts         #   buildHammam — the bathhouse: its portal and
                        #   inscription, the furnace, the domed deck with its
                        #   glass eyes, and the hot room
      granary.ts        #   buildGranary — the mud silos in the alley
      qubba.ts          #   buildQubba — the saint's domed tomb, limewashed
      graves.ts         #   buildGraves — one row of kerbed graves and steles
      fuelStation.ts    #   buildFuelStation — the highway's state fuel station:
                        #   a panelled, lettered canopy on clad columns, two
                        #   pump islands, the kiosk with its vent stacks, the
                        #   water tank, the tyres and the pylon sign
      tent.ts           #   buildTent — the herders' black goat-hair tent
      townGate.ts       #   buildTownGate — a side's home gate: the town's
                        #   1980s highway arch made a checkpoint, on the
                        #   `gatehouse`'s nine colliders
      walls.ts          #   buildCompoundWall, buildBlastWall, buildSandbags
      pylon.ts          #   buildPylon — the grid's precast H-section pole: a
                        #   power pole that carries the SPAN of line ahead of
                        #   it (`length`), so a chain of them draws one line
                        #   across ground a placement cannot otherwise reach
                        #   off the end of. Every height a span meets is a
                        #   constant, and it samples `BuildCtx.terrain` for the
                        #   far end's ground
    NavGrid.ts          # Walkable-surface graph + precomputed flow fields
                        #   (the offline page's build has the graph and NO
                        #   fields — `BuildOptions.navFields`; the core's world
                        #   steers its bots)
    CoverMap.ts         # Baked per-surface directional cover masks — baked
                        #   only where an AI runs (buildSimWorld); the page's
                        #   build carries none (`GameMap.cover` null)
    boxGeometry.ts      # Analytic WorldBox primitives, shared by NavGrid /
                        #   ObstacleField / CoverMap
    groundNear.ts       # The floor under a point, terrain or box, within a band
                        #   of a height: a bot's feet and a drawn boot's
    ObstacleField.ts    # Sub-cell collision push-out for thin props, and two
                        #   bucketed queries over the same boxes: `groundAt`,
                        #   what a track contact — and now a body's feet —
                        #   stands on, and `wallAt`,
                        #   its mirror — what is IN THE WAY, which is what an
                        #   AI driver's whiskers ask
    boxIndex.ts         # The build-time uniform grid over collider boxes, so
                        #   scatter placement and the occlusion bake stop
                        #   walking all of them
    props/              # Scatter props: trees, graves, rubble, braziers,
                        #   boulders, brambles, barrels, and the understory —
                        #   ferns, fallen buttress logs, carved stelae — plus
                        #   the mid-story, the liana veil, which is NOT a
                        #   scatter prop: the jungle tree hangs it off its own
                        #   fronds, because scatter placement is what pushed it
                        #   away from every crown on the map. One file per
                        #   prop; a prop never imports another
      index.ts          #   The set's header and barrel: the contract every
                        #   builder obeys, and what `MapBuilder` imports
      palette.ts        #   The colours more than one prop wears, and
                        #   `RIM_WOOD` and `RIM_MAPLE`, the paint a rolling
                        #   rim's woods wear
      geometry.ts       #   The shapes more than one prop is built from: `tri`,
                        #   the `V3` arithmetic, the `Sheet` a fine leaf is laid
                        #   on, a rachis's frames, `prism`, `loft`, `geodesic`
      crown.ts          #   The crown the ash and the maple share: clumps of
                        #   leaf with nothing solid in them (`CrownSpec`,
                        #   `leafClump`), what casts for one (`clumpShade`),
                        #   `crownPart` and `rigVerts`, which the bamboo
                        #   borrows
      frond.ts          #   `layFrond`: the feather frond both palms are
                        #   crowned with, and its two blades, near and far
      deadTree.ts       #   buildDeadTree — the stag-headed snag
      pine.ts           #   buildPine — the spruce-habit conifer
      ash.ts            #   buildAshTree — the hedgerow ash, where its
                        #   clumps stand and the spray they are drawn in
      jungleTree.ts     #   buildJungleTree and buildLianaVeil — the feather-
                        #   frond palm and the curtain it hangs from its crown
      fern.ts           #   buildFernClump — the shuttlecock fern
      palm.ts           #   buildPalm — the date palm
      maple.ts          #   buildMaple and buildLeafLitter — the temple
                        #   valley's maple and what it drops
      bamboo.ts         #   buildBamboo — a stand of jointed culms swaying
                        #   from the ground, with their shoots and stumps
      fireDrum.ts       #   buildFireDrum — the open burn barrel
      boulder.ts        #   buildBoulder — the glacial erratic and `rockData`
      cask.ts           #   buildBarrel and `caskData`, the coopered cask the
                        #   structure kit's crate stack borrows
      small.ts          #   The few-dozen-line props: buttress log, stele,
                        #   gravestone, lantern, fungus, log, bramble, rubble
      junk.ts           #   The city's own dressing: skip, bins, pallets, cone,
                        #   litter
      sharedDraws.ts    #   SHARED_DRAWS — what each builder takes from the
                        #   build's shared scatter stream, replayed without
                        #   building it, so a placement wearing a variant
                        #   spends exactly what its builder would have.
                        #   `kit:hash` fails if a replay and its builder differ
    textures.ts         # Generated canvas textures: the cobbles, and the floor
                        #   surfaces — noise fields posterized onto a ramp of
                        #   the map's floorColor, albedo and height in one pass;
                        #   handed out as Pictures, the factory making each our
                        #   texture (X5.4d) and keying their cache (X6.1d,
                        #   where the scene did) — this file never touches a GPU
    floorSurfaces.ts    # What the valley floor is MADE of: the surface roster
                        #   and the ONE place a floor material is built
    environment.ts      # EnvironmentSpec + applyEnvironment, applyClearColor
                        #   (the one write of the frame's clear colour,
                        #   SceneFrame.clearColor; the boot's too), and
                        #   bodyDrawDistanceOf — the one reader of a map's body
                        #   draw distance, capped at its own fogEnd — and
                        #   hullDrawDistanceOf, the hull's (X4.2d): absent is
                        #   NO distance, a stated one capped at fogEnd and
                        #   RAISED to hullDrawFloor (a hull's gun reach, so no
                        #   setting buys an unseen shooter)
    maps.ts             # MapDef + the MAPS registry. The only EXISTING file a
                        #   new map has to touch (plus collision-hash's MAPS).
                        #   `MAPS` is an `import.meta.env.DEV` ternary and must
                        #   stay one — that fold is what keeps the proving
                        #   ground out of both bundles. Also loadHeights/
                        #   heightsOf and loadCollision/collisionOf: a map's
                        #   floor and its collider bake are both LAZY imports,
                        #   and this is where they are asked for and remembered
    buildProfile.ts     # Where the time behind the loading card went, per
                        #   phase. DEV ONLY and a no-op otherwise; the handle
                        #   is `window.__buildProfile()`
    collision.ts        # MapCollision: the shape of a baked collider set, and
                        #   the tuple->WorldBox expansion the server rebuilds
                        #   from. Names no map; reached via MapDef.collision,
                        #   a LAZY import, so neither bundle carries one. The
                        #   server is no longer its only reader — the menu's
                        #   schematic draws a map nothing has built yet, and
                        #   this is the only description of its buildings that
                        #   exists outside a built world. The page's own match
                        #   loads this committed bake as the server does
                        #   (`loadSimWorld`)
    fingerprint.ts      # A comparable summary of a built world — the nav graph,
                        #   not the boxes. What `npm run parity` diffs
    hollowmere/layout.ts      # A MAP — every placement, flag and spawn
    hollowmere/heights.ts     # GENERATED floor heights (`npm run hollowmere`).
                              #   Reached via MapDef.heights, a LAZY import —
                              #   a map's grid is not in the main bundle
    hollowmere/environment.ts # Palette, fog, mist, particles, the moonlit night
    hollowmere/collision.ts   # GENERATED collider boxes (`npm run collision`)
    greyfen/layout.ts         # The second map: a jungle valley with a
                              #   plantation at its heart — the manor on C, a
                              #   stilt village, the ferry, the temple on its
                              #   hill, a dug-in camp, and the landing, the
                              #   sawmill and the old city between them.
                              #   GENERATED by `npm run greyfen`, its only
                              #   author
    greyfen/heights.ts        # GENERATED floor heights (`npm run greyfen`) —
                              #   a Y-shaped river wadeable everywhere, the
                              #   temple's hill, the spine, the old city's
                              #   hollow and the lagoon. LAZY
    greyfen/environment.ts    # Palette, fog, sun, the storm and its beams — a
                              #   jungle morning under breaking cloud
    greyfen/collision.ts      # GENERATED collider boxes (`npm run collision`)
    coldharbour/layout.ts     # The third map: a harbour town on a bay. The
                              #   first that is not 240 m (`size: 320`) and the
                              #   first that stacks floors (`surfaces: 4`).
                              #   GENERATED by `npm run coldharbour`
    coldharbour/heights.ts    # GENERATED floor heights — the town in level
                              #   terraces round a low-water harbour cut to a
                              #   wadeable bed. LAZY, like every heights.ts
    coldharbour/environment.ts# Palette, sun, the fair sky off the sea, and the
                              #   first map with no fog wall (`fogEnd: 480`)
    coldharbour/collision.ts  # GENERATED collider boxes (`npm run collision`)
    harrowmead/layout.ts      # The fourth map: a farming village in a green
                              #   vale (`size: 400`) — a green with the church
                              #   and the inn, five flags in rolling, hedged
                              #   country, and the second map with armour.
                              #   GENERATED by `npm run harrowmead`, its only
                              #   author
    harrowmead/heights.ts     # GENERATED floor heights (`npm run harrowmead`)
                              #   — rolling hills, level plots and a brook cut
                              #   to a constant wadeable bed. LAZY
    harrowmead/environment.ts # Palette, sun, the fair evening sky — high
                              #   summer, no fog wall (`fogEnd: 520`)
    harrowmead/collision.ts   # GENERATED collider boxes (`npm run collision`)
    sarab/layout.ts           # The fifth map, and the one ENGINE_UPGRADE.md
                              #   exists for: a desert town, 900 m of play
                              #   inside 1500 m of ground. GENERATED by
                              #   `npm run sarab`, its only author — its header
                              #   carries the argument. The
                              #   first map to state `blockSize`/`terrainBlock`
                              #   and the first whose `fogEnd` is inside its own
                              #   diagonal
    sarab/heights.ts          # GENERATED with it — dunes, each quarter
                              #   flattened dead level, and a wadi cut through
                              #   all of it. 226x226 vertices, the biggest in
                              #   the tree by an order of magnitude, and LAZY
    sarab/environment.ts      # Palette, high sun, dust, the fair sky at its
                              #   bluest — an hour before noon, and the first
                              #   spec written for a map that can
                              #   be FOGGED (`fogEnd: 560` inside a 1273 m
                              #   diagonal) and the first to state a
                              #   `bodyDrawDistance`
    sarab/collision.ts        # GENERATED collider boxes (`npm run collision`)
    cinderhaven/layout.ts     # The sixth map and the biggest: a harbour town on
                              #   a volcanic island at night, 1500 m of play
                              #   inside 2000 m of ground. SEEDED by
                              #   `npm run cinderhaven` on Sarab's precedent.
                              #   The first map whose FLOOR is the level — what
                              #   is land, where the sea goes and which slopes
                              #   sever are one function — and the first whose
                              #   town is generated as a STREET NETWORK with
                              #   the houses turned to face it. A C-shaped
                              #   island round a wadeable bay, with a control
                              #   point on the rock in the middle of it and
                              #   every waterfront DERIVED from where the floor
                              #   crosses the sea rather than authored
    cinderhaven/heights.ts    # GENERATED with it — a harmonic coast, a 120 m
                              #   cone masked by it, CINDER BAY cut through
                              #   both, and Chapel Rock raised in the middle of
                              #   the bay after the cut. 251x251 vertices, the
                              #   biggest in the tree, and LAZY
    cinderhaven/environment.ts# Palette, sky and light — and the one map lit
                              #   from the MOUNTAIN rather than from a moon, so
                              #   the disc, the halo and every god ray hang
                              #   over the crater
    cinderhaven/collision.ts  # GENERATED collider boxes (`npm run collision`)
    skarnvik/                 # The eighth map, a ROUGH: layout.ts and heights.ts
                              #   GENERATED by `npm run skarnvik`, collision.ts
                              #   baked, environment.ts a placeholder night
    kurenai/layout.ts         # The seventh map: a temple town in a mountain
                              #   valley as the maples turn, 240 m of play
                              #   inside 440 m of ground, infantry only, 8 a
                              #   side. SEEDED by `npm run kurenai` on Sarab's
                              #   precedent, against a REFERENCE FRAME
                              #   (`reference-media/new-map.jpg`): a river
                              #   through the town under an arched bridge, a
                              #   pagoda precinct on a terrace, a shrine at the
                              #   top of a tunnel of torii
    kurenai/heights.ts        # GENERATED with it — rolling ground, two hills,
                              #   the districts levelled by a weighted average,
                              #   the river's corridor, then the channel, the
                              #   koi pond and the hot spring cut. LAZY
    kurenai/environment.ts    # Palette, sky and light: a 14.5-degree gold sun in
                              #   the north-west (Harrowmead's derivation), a
                              #   rose haze that starts close, the fair sky at
                              #   dusk, and falling red leaves as the particle
                              #   field
    kurenai/collision.ts      # GENERATED collider boxes (`npm run collision`)
    proving/layout.ts         # DEV ONLY, and NOT a level: the proving ground
                              #   ENGINE_UPGRADE.md S0 measures against. A city
                              #   block grid at Coldharbour's collider density
                              #   over a play square several times the size.
                              #   GENERATED (`npm run proving`), gated out of
                              #   every bundle by `scripts/check-proving.mjs`
    proving/heights.ts        # GENERATED with it — level under the streets, and
                              #   the third string check-proving.mjs greps for
    proving/collision.ts      # GENERATED with them, by `npm run collision --
                              #   proving`, and the only reason the AUTHORITY can
                              #   be run on this map (ENGINE_UPGRADE.md S9). The
                              #   fourth string check-proving.mjs greps for
    proving/environment.ts    # The one hand-written file there. A dry noon
                              #   under the fair sky, `fogEnd` past the map's own diagonal, so
                              #   nothing measured on it is hidden by weather
  ui/                   # One .css beside each module that writes markup
    base.css            #   Reset, canvas, #hud root, and ONLY primitives two
                        #   or more screens share — the tokens, .ui-eyebrow and
                        #   .ui-facts (all that is left of the retired SHELL),
                        #   and THE FRONT END's unit (`--u`, the `--t-*` scale)
                        #   and prompt glyphs, shared by every title screen.
                        #   Imported by main.ts
    HUD.ts/hud.css      # Gameplay chrome ONLY: tickets, flags, capture panel,
                        #   vitals, ammo, the stowed slot, hitmarker, killfeed,
                        #   score feed, damage arcs, +
                        #   .paused/.editing/.dying. NO crosshair: the fitted
                        #   sight is the only aim mark in the game
    SquadHud.ts         # The player's squadmates in the field: a mark over each
      squad.css         #   body, never near the middle of the screen or with a
                        #   sight up, and a strip of names under the minimap
    OrderWheel.ts       # The flags round a wheel while a squad's leader holds
      orderwheel.css    #   the order button, and what letting go would do
    Scoreboard.ts       # The Tab board, a screen whose lifetime is the ROUND's
      scoreboard.css    #   (pushed from tick on playing, dying and deploy), set
                        #   on the FRONT END's unit: the two reinforcement
                        #   counts facing each other as its title, each side's
                        #   list the round-over card's board line for line.
                        #   Built straight after HUD; z-index 9 puts it over
                        #   the deploy screen
    MenuBackdrop.ts     # #menu-shot, the map photograph the front end stands
      backdrop.css      #   on: a root of its own so it survives a card being
                        #   rewritten and stays UNDER the scrim, drifting, two
                        #   layers cross-fading on a decode. Built by Game just
                        #   before the overlay and handed to it and to the
                        #   lobby, so there is one picture
    OverlayScreen.ts    # The four cards — menu, round-over, pause, building —
      overlay.css       #   the .overlaid class they raise, and which map the
                        #   MenuBackdrop it is handed shows. The menu is a
                        #   title screen on its own grid of named areas (four templates, one unit,
                        #   `--u`), the map's name as the hero, a column of the
                        #   round's decisions — a REEL of map photographs, the
                        #   enemy, the kit, Deploy — a system bar, and an INTEL
                        #   plate on whatever the cursor rests on. MENU_ITEMS
                        #   is a RING; prompts are per DEVICE (`dev-*`); the
                        #   card is BUILT on a raise and PATCHED after. The
                        #   BUILDING card stands in the menu's frame: the same
                        #   hero and photograph, a load plate where Deploy was,
                        #   a briefing plate and a field note — and nothing
                        #   that needs a frame after the build starts. The
                        #   ROUND-OVER card stands in it too: the RESULT as the
                        #   title in the winner's colour over the map's
                        #   photograph, a column of the reinforcements, your
                        #   own round and Another round (a ballot of map
                        #   plates, or a wait plate, in a match), the top of
                        #   the board as the intel, and Main menu / Leave
                        #   match in the system corner. The
                        #   PAUSE is a title screen for the round it holds and
                        #   the one card that does not take the screen: the
                        #   map's name as the title (Paused / Match live), your
                        #   round so far, and a column of plates — Resume the
                        #   hot one, the way back — anchored left over the round
    fieldNotes.ts       # The building card's one line of advice: a table of
                        #   notes about how this game plays, numbers read off
                        #   CONFIG, armour notes only on armoured maps, never
                        #   the one told last time, and no key named
    mapPlan.ts          # WHAT all three of this interface's maps draw, as one
                        #   description: the floor, the water, the
                        #   carriageways and the masses standing on them — and
                        #   nothing about a round. Two adapters make one,
                        #   `planFromWorld` off a built GameMap (the deploy
                        #   screen, the minimap) and `planFromLayout` off a
                        #   MapDef plus whichever of its two lazy halves have
                        #   landed (the menu, where nothing is built). A mass
                        #   is filed by its LONG RUN and not by its area: a
                        #   building is walls, and a wall is 0.25 m thick
    mapPaint.ts         # The LOOK of one, for all three: paper, hillshade,
                        #   contours at an interval chosen so they never crowd,
                        #   the derived waterline, the carriageways, the fences
                        #   and the built mass — closed into silhouettes and
                        #   laddered by height — then the survey grid. Plus the
                        #   two marks all three share, a control point's zone
                        #   and the hexagon `hud.css` names it with. Colour
                        #   means OWNERSHIP here and nothing else does
    MapThumb.ts         # The menu intel's map schematic: the projection into
                        #   the intel plate's canvas, and the flags and home gates
                        #   over the plan. Never touches a built GameMap — the
                        #   menu is the one screen where there is none — so it
                        #   takes the FLOOR and the COLLIDER BAKE as arguments
                        #   that may be absent and draws what it has, in up to
                        #   three passes as they land. `paintMapThumb` is that
                        #   fetch-and-repaint, shared by the menu and the lobby
    mapShots.ts         # The PHOTOGRAPH behind the menu: one shot per map
                        #   (shots/<id>.avif, imported ?url) and the VANTAGE it
                        #   was taken from, which is what lets `npm run shots`
                        #   retake it rather than hunt for the frame again. A
                        #   map with no row here simply has no backdrop. Not a
                        #   field on MapDef, because the SERVER imports those.
                        #   Also the menu reel's THUMBNAILS, downscaled once a
                        #   session on the client rather than committed — which
                        #   the lobby's match plates wear too
    DeployScreen.ts     # The between-lives screen, a TITLE SCREEN for the
      deploy.css        #   POSITION the cursor is on: its name set large over
                        #   the round's tickets and flags, a column of position
                        #   plates over a row of SQUADMATE tiles (dimmed with
                        #   the reason when one cannot be used), the kit plate (L/Y) and a Deploy plate that
                        #   fills over the reinforcement clock, the map's PLAN
                        #   as the stage, an intel plate (the position and the
                        #   round), Pause in the system corner. The plan is
                        #   mapPaint's, PRERENDERED once per map and blitted —
                        #   this screen redraws every frame and Cinderhaven is
                        #   3,700 colliders — and the one of the three that
                        #   letters its grid. The offer is live, so the cursor
                        #   is held by IDENTITY; a plate or a marker PICKS and
                        #   Deploy fires; #hud.deploying takes the HUD's chrome
                        #   off; in a netplay round a confirm is a REQUEST and
                        #   says so
    LoadoutScreen.ts    # Kit screen, laid out as the MENU is and consistent
      loadout.css       #   with it alone: the weapon's name as the title, a
                        #   bottom-anchored column of SLOT plates (up/down),
                        #   a RAIL of the cursor slot's options under the
                        #   weapon (left/right, applied), the bumpers turning
                        #   the weapon from anywhere, an INTEL plate with the
                        #   chart DERIVED from CONFIG.weapons, Back in the
                        #   system corner. Built once, PATCHED after; the bay
                        #   the turntable stands in is MEASURED every frame
                        #   (stageBay), so nothing sharing its column may
                        #   change height. Four templates; phones are LANDSCAPE
    prompts.ts          # The prompt drawn ON a control for the device in hand
                        #   (`glyph`, `InputDevice`, `guessDevice`, and
                        #   `markDevice`, the `dev-*` class write) — shared by
                        #   the five title screens; the kbd.gl rules and the
                        #   shared `--u` unit are base.css's
    SquadScreen.ts      # Who leads the squad and where it goes, over the deploy
      squadscreen.css   #   screen and the pause: the flag being worked as its
                        #   title, the flags to order it to, its four people
    SettingsScreen.ts   # A title screen for the PAGE of settings, laid out as
      settings.css      #   the menu and the kit are: the page's name is the
                        #   title, the pages a tab strip the bumpers turn, the
                        #   rows plates built from a ROW TABLE — a stepper, or
                        #   a slider where the ladder is too long for one (the
                        #   thumb picks an option INDEX, so both are the same
                        #   choice) — an intel plate, Back in the corner. Row 0
                        #   is the tab strip, so a pad reaches every page
                        #   through the list; the Input page carries the
                        #   bindings for the device in hand. Laid over the
                        #   scene: #hud.setting hides every other screen.
                        #   Owns no setting: picks leave through onChange and
                        #   return as setValues. Prints the build stamp small
                        #   in its bottom corner
    buildStamp.ts       # Which build this page is: the commit and day
                        #   vite.config.ts stamps into index.html's
                        #   <meta name="greywatch-build">, read off the
                        #   document the worker served, never the bundle
    LobbyScreen.ts      # The match browser, a TITLE SCREEN for the match the
      lobby.css         #   cursor is on: its map's name over its photograph
                        #   (the menu's MenuBackdrop, handed in), two pages
                        #   on a tab strip the bumpers turn — JOIN (a plate per
                        #   match, with a slice of its map's picture) and NEW
                        #   MATCH (region/map/bots steppers and Start match) —
                        #   an intel plate with the seats and the map's plan,
                        #   Refresh (R/X) and Back in the system corner. Rows
                        #   are DERIVED from the results and kept by IDENTITY;
                        #   everything off a network is written with
                        #   textContent (`Fill`). Fetches nothing — Game hands
                        #   it the regions and each answer as it lands. A match
                        #   row is a REGION and an id (every region has an m1).
                        #   The pickers are what a match CREATED here is built
                        #   with; joining takes that match's server and map.
                        #   One region drops the region column and picker.
                        #   #hud.lobbying takes the menu off the glass
    Minimap.ts          # Corner minimap, player-centred and heading-up: flags,
      minimap.css       #   friendlies, firing enemies, and a rim marker for
                        #   every control point the zoomed view does not reach.
                        #   Its backdrop is mapPaint's plan, prerendered north-
                        #   up at the live scale and turned under the player;
                        #   the plate's translucency is one alpha on that BLIT.
                        #   The one canvas that RESIZES itself: the box is
                        #   --hud-map and the backing store follows it
    CullCheckPanel.ts   # ?cullcheck's readings on the glass, for a phone with
      cullcheck.css     #   no console. A DEVICE on #hud like ProfileChip; built
                        #   only under the flag
    ProfileChip.ts      # The frame profiler's corner of the HUD: what the ring
      profile.css       #   is holding, and the four buttons that get a capture
                        #   off the device or into the reader. A DEVICE on #hud
                        #   like TouchControls, not a screen. The buttons exist
                        #   because the pointer is LOCKED — F3 is the desktop
                        #   path to KEEP, and a phone has only the buttons.
                        #   VIEW hands the full report to
                        #   public/profile_viewer.html through localStorage,
                        #   which works only because the reader is on the game's
                        #   OWN ORIGIN; VIEWER_PATH here is one of the three
                        #   places that path is spelled. Delivery (clipboard,
                        #   then execCommand, then download) is this file's;
                        #   the ring is never reached for. benchDone writes a
                        #   finished benchmark to the hand-off key with no tab
                        #   (no gesture to open one) and keeps a line up
                        #   — and setHold raises #prof-hold, the TAP a
                        #   touch device's benchmark waits for (Game.holdBench)
    TouchControls.ts    # The on-screen controls a phone plays with: a FLOATING
      touch.css         #   (or, by setting, FIXED) movement stick in the left
                        #   zone, a look DRAG in the right one, and the button
                        #   cluster over both. A
                        #   DEVICE, not a screen that acts — InputManager polls
                        #   it (setTouchSource) exactly as it polls a gamepad,
                        #   so nothing in gameplay has heard of it. The one
                        #   thing on it that is not input is the pause button,
                        #   which a phone has no Escape key for. Game pushes the
                        #   states it draws or acts on but cannot know
                        #   (crouched, the magazine wanting attention, whether
                        #   aim-on-fire applies and the sight is up yet, the two
                        #   vehicle verbs, and WHAT THE THUMBS ARE ON — a body's
                        #   controls or a crewed hull's, setMode, a button
                        #   outside them being off the glass rather than dimmed)
                        #   and decides when it is up: `playing`, and only while
                        #   touch is the device in hand
    ping.ts             # What a latency LOOKS like — the text and the quality
                        #   band, shared by the scoreboard's column and the
                        #   lobby's reading so the two cannot disagree. No
                        #   markup and no stylesheet of its own
  sim/                # The simulation core (BABYLON_EXIT.md X2.5a): moved out
                      #   of server/ because it is not the server's. Reads no
                      #   clock and draws no seed — the HOST hands it both — and
                      #   imports nothing from server/. Every file is a root of
                      #   check-babylon-free.mjs
    SimCore.ts        #   The simulation, on every host: `Match` (a remote
                      #   authority, or the page's own local match offline),
                      #   `simulate` and corecheck — no page holds one. The one
                      #   place the simulation's systems meet, wired once here
                      #   by callbacks (systems never import each other). Owns
                      #   the armour too — the fleet, the bot crews and the AT
                      #   kit — plus `seat`, the one writer of a chair (the
                      #   page's `mount`/`clearVehicle` are only its picture
                      #   half). Builds the SIMULATIONS only, never a view, and
                      #   has no engine and no scene. `startRound(RoundSpec)` is
                      #   synchronous (`pool` + `fielded`); `anchor`/`drop` are
                      #   the host's clock; `SimCoreOptions` (rewind,
                      #   hostHoldsRespawn, timing, reportGap) are the hosts'
                      #   roles and change no rule. A person
                      #   reaches it through `submit` alone (commands.ts), and
                      #   the rules a command meets — pouches, seat policy,
                      #   `deployPerson` — are here once. No outward callback:
                      #   it SAYS everything through events.ts, and the host
                      #   `drain`s after every call. Publishes no copy of its
                      #   state; `timing` is the last timed step's row
    stepTiming.ts     #   SIM_PHASES (the step's five timed phases, in order)
                      #   and StepTiming, the row `SimCore.timing` holds, and
                      #   how rows SUM (`addStepTiming`) — the local match
                      #   sums an advance's steps, the page every answer a
                      #   frame files. Measurement only, filed by the page's
                      #   profiler and printed by `simulate --phases`
    commands.ts       #   The SimCommand vocabulary `SimCore.submit` takes:
                      #   the gameplay ClientMessages after validation, with
                      #   host-resolved data (ShotWeapon's five numbers, kit
                      #   pouch sizes).
                      #   A person's hull is REPORTED (drive/gun), never
                      #   steered — no command carries a stick. Plain data only
    events.ts         #   The event ring: the vocabulary (EV), each kind's
                      #   payload layout, the writers SimCore calls, the
                      #   EventCursor a drain swaps into, and decode/toObjects.
                      #   Every number captured at emission; kind byte + tick +
                      #   12 float64s a record, an int side array for pane
                      #   lists. Allocation-free to write
    SimPlayer.ts      #   A person as the simulation sees one — a match's
                      #   peer or the offline page's player — driven by
                      #   commands; the only position the core trusts
    simWorld.ts       #   buildSimWorld: the solid world rebuilt from the baked
                      #   boxes and the floor as DATA (queries, nav, cover — no
                      #   mesh): the collider half of MapBuilder and nothing
                      #   else. Loads nothing; the host does
    LagComp.ts        #   Position history + the rewind around a shot, kept
                      #   only under `SimCoreOptions.rewind` (every Match's,
                      #   the page's own local match included).
                      #   `resolve` takes a callback so the restore cannot be
                      #   skipped
    reportedLanding.ts #  The crash of a hull a PERSON flies (FINDINGS 60):
                      #   `Vehicle.update`'s jolt asked of the accepted `drive`
                      #   reports (plank via `Vehicle.restAt`, the reporter's
                      #   clock — Match's BOUNDED one on the authority), cost
                      #   owed until SimCore spends it; a correction's
                      #   `resync` rebases, a touchdown after one still pays
  net/                # Multiplayer, client side — and from X2.5c C4 every
    protocol.ts       #   round's: offline is a session on a local match.
                      #   The wire format — with localWire.ts, the only
                      #   modules here the server imports. Pure types + the
                      #   rates both ends must agree on. No Babylon, no DOM,
                      #   no CONFIG
    localWire.ts      #   protocol.ts's twin for a match the page hosts: the
                      #   owner channel's calls and replies, OwnerPort, and
                      #   PORT_CLOSE. Pure types and one constant, loaded by
                      #   the page, the Worker and Node alike
    Connection.ts     #   Connection lifetime, reconnect, and the server-clock
                      #   offset every interpolated body is drawn against.
                      #   Dials a ClientTransport: a WebSocket to `url`, or
                      #   `JoinOptions.dial`'s (a local match's port). A
                      #   silence timer retries a socket that has said
                      #   nothing for `CONFIG.net.silenceTimeout`
    transport.ts      #   ClientTransport and its two kinds: socketTransport
                      #   and portTransport (protocol text both ways, and
                      #   PORT_CLOSE, the one word a port cannot say itself).
                      #   `watched`: whether silence means the far end is gone
    LocalMatch.ts     #   The OWNER's client to a match the page hosts
                      #   (server/localMatch.ts): calls awaited in order, so
                      #   any is a settle (`settle` is the bare one); `advance`
                      #   and `hold` posted every frame; `dial`, a person's
                      #   port in (or a watcher's); a stall watchdog
                      #   (standing down until the host first answers, then
                      #   a heartbeat whenever nothing is owed), so a dead
                      #   host is said (`onLost`);
                      #   `behind`, the owner's back-pressure (seconds). Not a
                      #   ClientMessage: no remote client can say it
    LocalOwner.ts     #   The page's OWNERSHIP of its own match: the host
                      #   (replaced when lost, up to CONFIG.net.localRehosts),
                      #   the begun line, `step` (the one door the clock is
                      #   advanced through, under the slack) and `pass` (the
                      #   rest of the frame as HELD), the summed step timing
                      #   and its skip count. Answers Game through four hooks;
                      #   imports no core/ module
    matchHost.ts      #   Where the page's own match runs: `openMatchHost`,
                      #   the boot's choice — a Worker proved up by a settle,
                      #   or (?simpage, or a Worker that did not come up)
                      #   this thread on a MessageChannel, through the one
                      #   value import of server/ in src/, a dynamic one.
                      #   The Worker's onerror is a log line: silence, the
                      #   watchdog's, is what calls a host lost, and
                      #   `MatchHost.replace` opens its successor
    NetSession.ts     #   One networked round — every round, from X2.5c C4:
                      #   the seam between Game and the wire. `local` says
                      #   whether the page OWNS the match, the one authority
                      #   question. A watcher's session is seated at slot -1
    NetRoster.ts      #   The pool of NetSoldiers + mirrored flags/tickets.
                      #   The client's stand-in for BattleSystem: same job on
                      #   screen, none of the job underneath. Numbers its
                      #   bodies by the match's table width (`setBlockWidth`,
                      #   off the welcome), re-addressing, never rebuilding
    NetGrenades.ts    #   Everybody else's grenades in the air, interpolated on
                      #   the same clock as the bodies, drawn by GrenadeFx's
                      #   own `GrenadeBody` off its kits (X4.4b). The
                      #   thrower's own is skipped — they are watching their
                      #   local copy
    NetVehicles.ts    #   Somebody else's armour: one interpolation buffer per
                      #   HARDSTANDING, feeding Vehicle.updateRemote. Owns no hull
                      #   — the fleet is VehicleSystem's on both sides — and the
                      #   hull the local player is driving is skipped, because
                      #   they are simulating it
    NetOrdnance.ts    #   The AT kit off the wire: rockets interpolated like
                      #   grenades, mines applied whole from the versioned
                      #   `mines` table, drawn by AntiTankFx's `RocketBody` and
                      #   `MineBody` off its kits (X4.4b). The shooter's own
                      #   rocket is skipped;
                      #   their own mine is NOT, because it is never predicted
    lobby.ts          #   GET /matches for ONE region. The only part of
                      #   multiplayer that is not the WebSocket. Times its own
                      #   request, which is the ping shown beside that region —
                      #   and owns clearRequestTimings, without which that
                      #   timing is not recorded at all
    regions.ts        #   Which match servers exist: the read of
                      #   public/regions.json, and the arithmetic that turns a
                      #   region's HOST into its socket and its list URL. Both
                      #   are resolved together, so browsing one server and
                      #   joining another is not representable
    HitCredits.ts     #   Rounds this client already cued a hitmarker for, and
                      #   the rule that a landed round is announced ONCE: a
                      #   FIFO queue of predicted hits the authority's verdict
                      #   claims. Expiring, so a round the server scored as a
                      #   miss leaves nothing standing. Cues nothing itself
    NetShotQueue.ts   #   Other people's rounds off the wire, waiting for the
                      #   netplay frame that draws them: an event is not a
                      #   frame, and a tracer spawned outside one HAUNTS. A
                      #   pooled, capped queue of SLOTS; draws nothing
    RegionBook.ts     #   WHICH region this client browses and joins: the list
                      #   once read, the player's pick, the fastest-answering
                      #   pick for one who has none, and ?server=. resolve() is
                      #   the funnel every socket and every list goes through.
                      #   Draws nothing and stores nothing — choose()/note()
                      #   hand back the row for Game to light up
  bench/              # The benchmark (?bench=<map>), a dynamic import behind
                        #   that flag — nothing here is on the boot path.
                        #   docs/profiling.md, "The benchmark", is the contract
    BenchScript.ts      # What the run shows, frame by frame: the vantages at
                        #   eight headings, the loop through the quarter with
                        #   the most built ground, the seeded bot-only round at
                        #   a fixed step. Counted in FRAMES, never wall clock,
                        #   and allocation-free per frame. Also the spectator's
                        #   bearing, and re-exports FightHash. Answers in
                        #   numbers; Game.updateBench spends
    fightHash.ts        # FightHash: one hash over every award and death of
                        #   the bench's round, with the step it landed on.
                        #   Imports nothing, so corecheck folds a local Match's
                        #   round with it too
    vantages.ts         # The reference bank's pose table (DIFF_VANTAGES),
                        #   moved here so the bank and the benchmark stand at
                        #   one set of poses; plans/webgpu-ref/vantages.mjs
                        #   re-exports it by Node's type stripping, so it is
                        #   ERASABLE syntax with no runtime import
  pwa/
    register.ts         # SW registration, the update check that is the only
                        #   thing that ever looks for a new build, and the
                        #   touch fullscreen gesture and the wake lock.
                        #   Knows nothing about the game
    sw.js               # The service worker, as a TEMPLATE — not typechecked,
                        #   never imported; vite.config.ts emits dist/sw.js.
                        #   Network-first for the navigation, cache-first for
                        #   the content-hashed rest
  shaders/
    CelShader.ts        # CelMaterialFactory: every lit material, as a KEY of
                        #   ours (MaterialKey.ts, X6.1c) and the RECIPE it is
                        #   drawn with (celRecipe); the program's body is
                        #   wgsl/celVertex.ts and wgsl/celSurface.ts, its
                        #   declarations src/render/'s. Every per-material
                        #   value is written through own() into the recipe;
                        #   nothing is pushed onto a material. The palette
                        #   material's recipe is emissiveRecipe
                        #   (emissiveMaterialOf the other way, for the glow's
                        #   rules); fillFrame and fillFrameTextures are the
                        #   frame's pulls off the factory's fields,
                        #   fillBakeFrame a reflection bake's frame (the
                        #   clouds held off, alpha 1, the probe's eye). writePaletteIndex stamps
                        #   a part's palette slot into its buffer's uv2 for
                        #   both palette merges (the map's, the soldier's)
    ShadowBindings.ts   # Every shadow a lit material samples (world, bodies,
                        #   lamps' atlas, lightning, clouds, foliage), held and
                        #   PULLED into the frame (no material walked since
                        #   X6.1c). `mats.shadows`; GI stays in the factory.
                        #   Every texture our frame binds of it is ours: a map's
                        #   own, the lit texel where it is off, the clouds'
                        #   field (X5.4d)
    CelInk.ts           # THE INK: one full-screen edge over the depth the
                        #   frame already wrote. Replaced Babylon's outline
                        #   hull AND MapBuilder's ink twins — Coldharbour
                        #   +32%, Harrowmead +51%. Only ever DARKENS. The CPU
                        #   half (the fog band) and `stage`, the post chain's
                        #   FIRST stage, our renderer's draw since X5.2d
                        #   (wgsl/celInk.ts; the glow's compose its last
                        #   line); the source's notes kept verbatim
    GlowPass.ts         # THE BLOOM'S RULES, owned end to end: an
                        #   emissive-only mask drawn against the FRAME's depth
                        #   (sized in the same function that asks for it),
                        #   Babylon's kernel blur at half and quarter
                        #   resolution (quarter and eighth off a box downsample
                        #   on the Glow setting's `low`), and an additive
                        #   compose the ink runs as its last line (no pass:
                        #   its text the ink's compiled module's glowAt,
                        #   composeIntensity, X5.2d) — WHEN, at what sizes and
                        #   with which kernel (glowKernels, every rung at every
                        #   render scale, for its declared pipelines). Since
                        #   X5.4e no target and no pass: the mask, the blur's
                        #   five and their passes are OUR renderer's
                        #   (FrameTargets, Renderer.recordGlowMask, GlowBlur),
                        #   asked through GlowDraws, handed in. Public API only
    Fxaa.ts             # FXAA's CPU half (the switch) and `stage`, the post
                        #   chain's stage our renderer draws it as since X5.2c2
                        #   (wgsl/fxaa.ts): Babylon's shader with
                        #   CONFIG.graphics.fxaa's three constants (sub-pixel
                        #   blend 0.25 where Babylon's 1.0 blurred the frame)
    MaterialKey.ts      # What a MATERIAL is: a key of ours (X6.1c), minted by
                        #   the factory for every variant, carrying only what
                        #   a reader asks (name, emissiveColor, alpha,
                        #   zOffsetUnits, blended) and a
                        #   creation `serial` over keys alone (the weapon's
                        #   opaque sort, was Babylon's uniqueId); isCelMaterial
                        #   is the vertex bake's question. Babylon-free
    EmissiveWorld.ts    # THE EMISSIVE PALETTE: the one material a map's merged
                        #   windows, lenses and embers wear, the colour a slot
                        #   in uv2.x — since X3.7c a material KEY and no
                        #   program (a MaterialKey since X6.1c: the merge keys
                        #   on it, the factory hangs its recipe off it,
                        #   GlowRules reads its white emissiveColor). Our renderer draws
                        #   the palette in every pass; no Babylon draw of it
                        #   is left, and
                        #   no mesh is made of it (none of anything since
                        #   X6.1g; one would have drawn nothing and bloomed
                        #   white in GlowPass).
                        #   Two per factory, by over-glass offset
    Dither.ts           # One LSB of triangular noise, in the three surface
                        #   shaders. Fixes 8-bit banding in the fog. Owns the
                        #   ARGUMENT and the WGSL; wgsl/chunks.ts files it as
                        #   celDither
    wgsl/
      chunks.ts         # The WGSL BODIES every surface shares, Babylon-free:
                        #   celBand, celCloud, celShadow, celGi, celProbe,
                        #   celProbeBox, celDither, celHaze, celSurface, celWall, celVertex, as
                        #   WGSL_CHUNKS —
                        #   the one table our renderer includes from. A body
                        #   declares NOTHING; the program states its own
      haze.ts           # celHaze: what everything fogs to by the way one looks,
                        #   and the two fans of beams in it. FAN, their layout
      stormSky.ts       # The storm: the layer, its light, its shadow and the
                        #   beams' two fans; STORM_LITE is the phone's
      strokes.ts        # The brush strokes every such sky's cloud is painted in: the
                        #   compute bake of their tile, and how a sky reads it
      aurora.ts         # The northern lights over a night: rays in bands of glowing air
      nightSky.ts       # The moonlit night: the stars, the moon and its seas, and
                        #   the storm's sheet in thin strokes in front of them; and
                        #   the night over a crater (STORM_VENT)
      fairSky.ts        # The fair sky: open air with the sun in it, and the
                        #   storm's sheet in broken strokes going by
      stormTile.ts      # The compute bake of the noise tile both are read from, and
                        #   the noise it and the strokes' tile are made of
      celSurface.ts     # The cel fragment's BODY as one function,
                        #   celSurface(): every term the cel material lights a
                        #   pixel with. Babylon-free; included by
                        #   src/render/. MAX_POINT_LIGHTS and MAX_PALETTE
      celWall.ts        # celWall: the relief on a wall, a beam or a roof — brick
                        #   and stone in courses, a coat broken off what it was
                        #   laid on, concrete off its bars,
                        #   planks and splits, slate on slate, and how deep —
                        #   as a normal, a tone and a shade for celSurface() to light
      celVertex.ts      # The cel VERTEX stage's body, celVertex(): the world
                        #   transform, the wind's ramp and rigged layers, the
                        #   varyings. Babylon-free; included by
                        #   src/render/; no y flip (the program's main owns it)
      fade.ts           # THE FADES as plain strings (X4.6e): an unlit
                        #   StandardMaterial's pixel read off its compiled
                        #   effect — the slot's colour, the opacity map, the
                        #   visibility last, EmissiveFog's fade — and the
                        #   spark's mask twin. Babylon-free: render/fadeProgram.ts
                        #   assembles it
      water.ts          # THE WATER as plain strings (X4.6d): analytic wave trains
                        #   DISPLACING the grid and lighting it from one function,
                        #   Fresnel mirror, light cut hard on the waves, the hole a
                        #   rotor tears in it, waveTrains. Babylon-free:
                        #   render/waterProgram.ts assembles it
      grass.ts          # THE GRASS as plain strings (X4.6c): blades BUILT in the
                        #   vertex stage off the mask (the keep threshold over
                        #   rank, the lean, the gusts carried downwind, bodies
                        #   pushing through) and the turf, a density RAMP blended
                        #   over the floor, its patches stitched edge to edge
                        #   (`TURF_LODS`). One lighting function for both.
                        #   Babylon-free: render/grassProgram.ts assembles it
      flame.ts          # The FIRE as plain strings our renderer assembles:
                        #   the noise and drawn clock, how hot a point of a
                        #   flame or of a burning pool is, the vertex stage
                        #   (a sheet turned to the eye, an ember, the pool)
                        #   and the banded pixel, its bloom under GLOW_MASK.
                        #   Babylon-free: render/flameProgram.ts declares them
      blast.ts          # The blast's BILLOW as plain strings (X4.4c): the
                        #   noise, the lumped vertex stage and the pixel — fire,
                        #   lit smoke, dissolve — and its bloom under GLOW_MASK,
                        #   one vertex text for both; PLUME is a crater's column,
                        #   WASH a rotor's skirt. Babylon-free:
                        #   render/blastProgram.ts declares them
      particles.ts      # The particle field's WHOLE modules: Babylon's
                        #   gpuUpdateParticles and gpuRenderParticles AS
                        #   COMPILED for the ash's box feature set, only the
                        #   bindings and the attribute fetch (pulled out of
                        #   storage) changed; PARTICLE_STRIDE. Babylon-free:
                        #   render/particleProgram.ts builds them
      emissiveWorld.ts  # The emissive palette's two BODIES (its vertex, its
                        #   pixel and the glow mask's) and MAX_EMISSIVE_PALETTE,
                        #   Babylon-free: render/emissiveWorld.ts declares
                        #   them for the main pass, a probe's bake and the
                        #   glow's mask — one vertex text (the mask's LEQUAL
                        #   tie); Babylon's declarations went at X3.7c
      giTrace.ts        # The irradiance volume's three COMPUTE passes (trace,
                        #   compose, vis) and the params layout they share
                        #   with GiVolume. RayWorld's box and floor queries,
                        #   ported: the volume traces the COLLIDERS, never a
                        #   mesh
      glowBlur.ts       # The glow's blur and box filter AS COMPILED (X5.2b):
                        #   the box filter's two modules copied off the parent's
                        #   device, and the blur's GENERATED, its text being the
                        #   kernel's — Babylon's _nearestBestKernel, Gaussian,
                        #   linear pairs, toFixed(8) constants and the tap split
                        #   on maxInterStageShaderVariables, then its processor's
                        #   output character for character (all ten kernels the
                        #   parent compiled reproduced). Babylon-free:
                        #   render/GlowBlur.ts draws them
      paperGrain.ts     # The GRADE's two modules AS COMPILED (X5.2c1): the
                        #   postprocess vertex stage with the grade's whole
                        #   LeftOver and the grade's fragment, the parent's
                        #   device text character for character with CONFIG's
                        #   constants where they were; the bindings, the
                        #   lattice constants and the 496-byte block's layout.
                        #   Babylon-free: PaperGrain.stage declares them
      celInk.ts         # The INK's two modules AS COMPILED (X5.2d): the
                        #   postprocess vertex stage with the ink's whole
                        #   LeftOver and the ink's fragment with the glow's
                        #   compose (glowAt) ahead of it, the parent's device
                        #   text character for character; the bindings and
                        #   the 112-byte block. Babylon-free: CelInk.stage
      fxaa.ts           # FXAA's two modules AS COMPILED (X5.2c2): Babylon's
                        #   own fxaa vertex stage (no scale multiply, the eight
                        #   sample coordinates) and the fragment with CONFIG's
                        #   three constants, the parent's device text character
                        #   for character (no Mali arm: it never ran under
                        #   WebGPU); the bindings and the 16-byte block.
                        #   Babylon-free: Fxaa.stage declares them
      motionBlur.ts     # The BLUR's two modules AS COMPILED (X5.2c2): the
                        #   postprocess vertex stage with the blur's LeftOver
                        #   and the smear's fragment, the parent's device text
                        #   character for character (SAMPLES off CONFIG); the
                        #   bindings and the 112-byte block (the mat3x3f as
                        #   three vec4 columns). Babylon-free: MotionBlur.stage
      volumetrics.ts    # The SHAFTS' modules AS COMPILED (X5.2c2): one
                        #   vertex text for every rung and the march's fragment
                        #   a rung (celCloud expanded; the rung, SAMPLES and
                        #   EDGE_FADE off CONFIG), the parent's device text
                        #   character for character; VolumetricRung, the
                        #   bindings and the 320-byte block. Babylon-free:
                        #   volumetricStages declares them
    FlameShader.ts      # THE FIRE: every open flame's one material. Flames
                        #   that boil on twos in hard bands, embers on the
                        #   smooth clock. A recipe key (a MaterialKey since
                        #   X6.1c; no Babylon stage since X5.3d): its `values` are what
                        #   our renderer draws every fire with
                        #   (render/FlameDraw.ts, its bloom too), the bodies
                        #   shaders/wgsl/flame.ts. The inks
    BlastShader.ts      # A BLAST's billow, what it is drawn WITH: BlastPaint (a MaterialKey),
                        #   the drawing, the flame's inks, the soot and the
                        #   dust, and the clock (no material since X4.4c: our
                        #   renderer draws every billow, render/BlastDraw.ts;
                        #   the WGSL is shaders/wgsl/blast.ts). Opaque, so the
                        #   ink draws between billows
    Volumetrics.ts      # Light shafts: raymarched through the shadow volume,
                        #   capped at the light's colour and SCREENED onto the
                        #   frame so a thick map's glare stays gold. The CPU
                        #   half (rung, basis, maps as Babylon and our renderer
                        #   hold them, air) and volumetricStages, one post chain
                        #   stage a RUNG, all declared (X5.2c2; modules
                        #   wgsl/volumetrics.ts)
    MotionBlur.ts       # Camera-rotation smear, reprojected from the aim
                        #   angles. The viewmodel is held out of it by DEPTH —
                        #   masked shift AND weighted taps — because a gun
                        #   hung from the camera never moves in screen space.
                        #   The CPU half (the previous basis, strength, cap)
                        #   and `stage`, the post chain's stage our renderer
                        #   draws it as since X5.2c2 (wgsl/motionBlur.ts)
    PaperGrain.ts       # The GRADE's CPU half — vignette / aberration /
                        #   damage flash, and a PAPER grain pinned to the world
                        #   through the frame's depth: octaves fixed in world
                        #   space, weighted by distance — and `stage`, the
                        #   post chain's stage our renderer draws it as since
                        #   X5.2c1 (render/PostChain.ts; its modules
                        #   wgsl/paperGrain.ts). The player's setting is still
                        #   stored as `filmGrain`, which is what it used to be
  render/               # OUR renderer (BABYLON_EXIT.md Phase 3). Never imports
                        #   Babylon — the build gate walks every file in it
    FrameSubmit.ts      # THE FRAME'S ONE ENCODER AND ONE SUBMIT (X5.4g):
                        #   made at construction and after every submit, as
                        #   Babylon's flushFramebuffer made its next; every
                        #   pass of the frame recorded into it (prepareEncoder),
                        #   finished and handed over in one queue.submit; the
                        #   frame's GPU timer under ?gpu; dispose the teardown
                        #   path, a lost device's (X5.4i), the encoder after
                        #   the last submit abandoned
    FrameTimer.ts       # ?gpu's whole-frame timer (gpu.frame, X5.4g): two
                        #   EMPTY compute passes of its own, the frame's
                        #   encoder's first and last commands, stamping its
                        #   start and end; one reading in flight, mapped after
                        #   the submit that carries it; timing says the
                        #   encoder being recorded is the one timed (what
                        #   claims a profiler row). Needs no browser flag
    frameHost.ts        # FrameHost (what the renderer needs from whoever owns
                        #   the frame — the game's frame since X5.4f,
                        #   core/SceneFrame.ts: the game's device (X5.4h, the
                        #   seam, babylonSeam.ts, deleted with Babylon's
                        #   engine), the draw phase's
                        #   two ends (onDrawPhase, X5.4e), the camera's matrix,
                        #   the frame's clear colour, the encoder every pass of
                        #   the frame is recorded into and a call after every
                        #   frame's submit — afterSubmit, X5.1b — both the
                        #   game's loop's since X5.4g),
                        #   DrawPhaseHooks, PassTargets
    FrameTargets.ts     # THE FRAME'S OWN TARGETS (X5.4e): the frame and its
                        #   depth, the glow's mask and its blur's five, each
                        #   made as Babylon's render target was (one level,
                        #   usage 23, viewed whole, zeros when made) from the
                        #   targets its pipelines are built against, and
                        #   remade where Babylon's was resized; the glow's
                        #   sampler; the frame's pass label. Records nothing
    ChainPasses.ts      # THE POST CHAIN'S PASS OWNER, ours (X5.4f; Babylon's
                        #   shaders/PostPasses.ts with public API from X5.2c1):
                        #   sizes the frame as the frame starts and names it
                        #   for its reader; the POOL (one target a pass
                        #   position, made as Babylon's RenderTargetTexture
                        #   was, rgba8unorm, usage 23, remade with the render
                        #   size) and its passes, cleared to the frame's
                        #   colour; the CANVAS's pass (Babylon's main pass: the
                        #   swap chain's texture, a depth32float of its own,
                        #   both loaded), begun exactly once a frame — by the
                        #   last stage, or empty at the frame's end
                        #   (finishFrame) — all into the prepare encoder
    Renderer.ts         # Renderer: the frame's uniforms, textures and their
                        #   group 0, the pipeline cache, the TextureMaker
                        #   (the textures the game paints, X5.4d), the frame's
                        #   targets and its own PASSES (X5.4e: the opening
                        #   clear and the main pass at the draw phase's end,
                        #   the mask, the blur's, into the prepare encoder
                        #   after the prepares, with Babylon's load ops and
                        #   clear values), the FrameDraws it
                        #   records at seven points of the MAIN pass, in
                        #   group 0's order, needing nothing in it:
                        #   before its alpha-tested meshes (the palette FIRST
                        #   in that draw, X3.6e), after every opaque surface
                        #   (afterSurfaces; the sky), where its
                        #   opaque and alpha-tested meshes end, right behind
                        #   that (particles; every particle field, X4.7c and
                        #   X4.7d), past where its particles were and ahead of
                        #   its blended list
                        #   (beforeBlended; FarthestRun, X4.6e), and after it —
                        #   and the
                        #   FramePrepares run as it begins (a compute cull),
                        #   the LATE ones after the rest (a probe's bake, which
                        #   samples what the others draw), recorded into the
                        #   host's prepareEncoder, never submitted, and timed
                        #   under ?gpu (its PassTimer, gpu.cull); a frame whose
                        #   targets are not made yet draws nothing, and tells
                        #   onRefused listeners. And the GLOW MASK's draws
                        #   (addGlowMask, X3.6d, and behind those
                        #   addGlowMaskBlended, the sparks' blooms, and
                        #   addGlowMaskLate, the weapon's): FIRST and LAST in
                        #   the mask's pass (recordGlowMask), off the main
                        #   pass's frame (onGlowMaskRefused); a GLOW BLUR
                        #   draw in a pass begun around it (glowBlurPass,
                        #   X5.2b, X5.4e); a prepare is handed the FrameContext
                        #   (group 0) as a draw is. (A POST CHAIN stage's draw
                        #   was QUEUED into the host's pass, postStageOpened,
                        #   from X5.2c1 until X5.4f: its passes are
                        #   ChainPasses')
    targets.ts          # FRAME_TARGETS, stated once: rgba8unorm, depth32float,
                        #   1 sample, flipY (the frame FrameTargets makes, as
                        #   CelInk's input was; not the canvas);
                        #   GLOW_TARGETS, the glow mask's: the same values for
                        #   its own reason (an rgba8unorm target, the frame's
                        #   borrowed depth); GLOW_BLUR_TARGETS, a glow blur
                        #   pass's: rgba16float, no depth, 1 sample, flipY
                        #   (X5.2b); POST_TARGETS, a post chain pool pass's:
                        #   rgba8unorm, no depth, flipY, and canvasTargets(
                        #   format), the canvas's: the swap chain's format,
                        #   its own depth32float (the ENGINE's until X5.4f),
                        #   not flipped (X5.2c1);
                        #   SHADOW_TARGETS, a world shadow
                        #   map's: r16float, depth32float, 1 sample, flipY
    frame.ts            # FRAME_BLOCK (group 0, binding 0 of every program:
                        #   camera, environment, wind, lights, shadows, GI,
                        #   palette LAST) and FrameUniforms, the plain struct
                        #   CelMaterialFactory.fillFrame fills; FRAME_TEXTURES,
                        #   the rest of group 0, and FrameTextures
    celMaterial.ts      # A cel material as WE draw one: its own block and
                        #   textures (group 1; a body's own kit palette under
                        #   CEL_OWN_PALETTE), the draw's world (group 2), and
                        #   CelRecipe — what the factory kept at its birth
    UniformBlockBuffer.ts # One uniform block's GPU buffer and the copy plan
                        #   from its values by the computed layout
    FrameUniformBuffer.ts # The frame block's UniformBlockBuffer, laid out for
                        #   the palette's variant; one buffer per pass
    HostBindGroup.ts    # A bind group from a group's DECLARED entries: our
                        #   buffers and our textures (OwnTexture; the host's
                        #   too until X5.4f), re-read every frame and re-made
                        #   only when a view moved
    PipelineCache.ts    # Shader modules, explicit bind-group layouts and
                        #   createRenderPipelineAsync pipelines, keyed on
                        #   variant, vertex layout, targets and state; the
                        #   front face by Babylon's rule; compute pipelines on
                        #   "auto" layouts unless the asker states one (the
                        #   storm sky's tiles), cached across maps; the compile
                        #   counts the warm-up waits on (CompileProgress); and
                        #   the SEAL a round is played under (a compile in
                        #   play is a DEV warning naming it, but for an ask the
                        #   asker says the seal allows: the glow blur on a DPR
                        #   change, X5.2b); vertex buffers only for a stage
                        #   ported off Babylon's quad (the glow's blur, the
                        #   post chain); a texture_depth binding laid out as
                        #   "depth" (X5.2c1)
    celFragment.ts      # The cel fragment as WE declare it: frame (group 0)
                        #   and material (group 1) uniforms and textures, the
                        #   inputs (CEL_VARYINGS), over the shared celSurface
                        #   body
    celVertex.ts        # The cel vertex stage as WE declare it, PULLED: the
                        #   attributes read out of storage arrays (group 2,
                        #   CEL_GEOMETRY) at the vertex the index names,
                        #   world identity or the instance's transform, over
                        #   the shared celVertex body — one stage for blocks
                        #   and scatter (X3.5b), and its PLACED twin, a whole
                        #   matrix at the draw's instance (the glazing, X4.6e);
                        #   a ZERO list entry draws
                        #   nothing (the corner clipped before any read), in
                        #   every stage sharing the decode. Every variant compiled by
                        #   plans/webgpu-ref/shaders.mjs
    celDepth.ts         # The world's DEPTH program (X3.6a): Babylon's
                        #   shadowMap shader as this game's generators compile
                        #   it — the light's clip z, no sway — pulled as the
                        #   cel stage is (pulledWorld), and its scatter twin;
                        #   its bodies are the bodies' map's too (bodyDepth)
    WorldDepth.ts       # The static world as a shadow pass records it: a
                        #   second VIEW of each of the map's culls (a slot a
                        #   pass a submit, a pass mask), the depth pipelines
                        #   by kind (a directional map's back or front faces,
                        #   a lamp's face), a pass's culls (cull) and its
                        #   draws into the caller's pass (draw) — a plain
                        #   draw a group, and a plain draw its scatter to the
                        #   shadow view's bound (InstanceCull.drawRange)
    bodyDepth.ts        # The bodies' DEPTH program (X4.1c): the directional
                        #   depth program's own bodies (celDepth) over the
                        #   instances of the unit box, a matrix each as
                        #   Babylon's thin instances laid it out
    bodyProgram.ts      # The BODIES' programs (X4.1d): the cel stage over a
                        #   kit's matte segments, the emissive palette's over
                        #   the visor, the visor's mask twin — a draw one RANK
                        #   of every body, an instance a body, a vertex pulled
                        #   through the body's order and its kit's ranges, its
                        #   world the body's segment matrix read whole; and
                        #   the three again behind a SCREEN DOOR (X4.1e), a
                        #   4x4 Bayer rank of the pixel against the body's
                        #   fade, read in the fragment stage (BODY_FADE) — that
                        #   faded cel pixel the one a fading hull is drawn with
                        #   too (fadedCelFragment, X4.2d). The effect pools'
                        #   draws run its plain three, labelled `pool` (X4.4b)
    figureProgram.ts    # The near soldier's programs: the cel stage over a
                        #   vertex turned by two joints' blended rotation, the
                        #   emissive palette's over the lenses, and their mask
    FigureDraw.ts       # Every soldier near enough to be looked at, skinned:
                        #   an indexed draw a side for its cloth and one for its
                        #   lenses, off what Game.drawBodies commits
    BodyDraw.ts         # Every BODY as OUR renderer draws it (X4.1d): the
                        #   kits on the GPU once, each frame's bodies as
                        #   instances — a rank's matte segments one draw, its
                        #   visors another, the visors again into the glow's
                        #   mask — off what Game.drawBodies commits and the
                        #   order and bloom the prepare pulls; a FADING body
                        #   (X4.1e) drawn after the whole ones by the faded
                        #   twin of each program, at its fade; pipelines asked
                        #   once a session, a failure (or a refused pass) the
                        #   round's (Game.worldFailed); installed for a round
    hullProgram.ts      # The HULLS' program (X4.2b): the cel stage over every
                        #   segment of a kind's kit, the kit palette its own —
                        #   X4.1d's body decode (a draw one RANK of every hull,
                        #   an instance a hull) with no visor, and a CHARRED
                        #   bit in the hull's kit word that reads the charred
                        #   slot in place of every segment's own; and its faded
                        #   TWIN (X4.2d), the vertex stage handing the pixel its
                        #   instance and the bodies' faded cel pixel behind the
                        #   screen door
    HullDraw.ts         # Every HULL as OUR renderer draws it (X4.2b): the
                        #   kits on the GPU once (a narrower kind padded to
                        #   the widest), each frame's hulls as instances, a
                        #   rank one draw (a size-gated or detail-dropped
                        #   segment a zero matrix), off what Game.drawHulls commits and
                        #   the order (and the segments the frustum culls) the
                        #   prepare pulls (Game.hullPull); a FADING hull
                        #   (X4.2d) drawn after the whole ones by the twin, at
                        #   its fade, each group's draw a rank its own span and
                        #   none where it has nothing, a frame with none fading
                        #   the draws it was;
                        #   installed AHEAD of the bodies, as Babylon's queue
                        #   drew the hulls; its two pipelines asked once a session,
                        #   a failure (or a refused pass) the round's
                        #   (Game.worldFailed); installed for a round
    BlastDraw.ts        # The blast's BILLOWS as OUR renderer draws them
                        #   (X4.4c): the two icospheres on the GPU once, each
                        #   frame's billows as instances, a batch one draw in
                        #   the order Game.blastPull hands (Babylon's frustum
                        #   test of its hand-set sphere, group 0's front to
                        #   back) and again into the glow's mask after the
                        #   pieces'; installed AHEAD of the pieces; its two
                        #   pipelines asked once a session, a failure the
                        #   round's; installed for a round. A second one is the
                        #   ash over a crater (systems/Plume.ts)
    FlameDraw.ts        # The FIRES as OUR renderer draws them: the
                        #   molotovs' patches and each map's world fires on
                        #   the GPU (setWorld/clearWorld; a patch written over
                        #   when it is laid again), a fire one draw of one
                        #   instance in the order Game.flamePull hands, and
                        #   again into the glow's mask after the billows';
                        #   installed FIRST of all ours at beforeAlphaTest;
                        #   its two pipelines asked once a session, a failure
                        #   the round's; installed for a round; in no bake
    flameProgram.ts     # The fire's program (X4.4d): its block, its geometry
                        #   (every fire surface's arrays, each draw's matrix
                        #   and bloom), FlameRecipe, and the main pass's and
                        #   the mask's modules — one vertex module for both
                        #   (the LEQUAL tie); the frame's eye, wind, fog and
                        #   opaque alpha, the rest the block's
    blastProgram.ts     # The billow's program (X4.4c): its block, its
                        #   geometry (icosphere arrays, each instance's
                        #   matrix, billow, warmth and bloom), BlastRecipe, and
                        #   the main pass's and the mask's modules — one vertex
                        #   module for both (the LEQUAL tie); the frame's
                        #   light, eye and fog, the rest the block's
    ZoneDraw.ts         # The capture ZONES as OUR renderer draws them (X4.6b):
                        #   the session's pipelines and a block a recipe worn; a
                        #   round's arrays (static and cloth) and indices from
                        #   finish to clear, the cloth's rewrite, one draw a
                        #   surface; the gate, the frustum and the nearest-first
                        #   order Game's, their place among the rest NearestRun's
    GrassDraw.ts        # THE GRASS as OUR renderer draws it (X4.6c): a blade
                        #   or turf mesh a run of one index
                        #   buffer, instanced, a patch an instance; the mask and
                        #   the block, the patches' buffers, the turf at "opaque"
                        #   and the blades where NearestRun has them fall; what is
                        #   in view is GrassSystem's
    WaterDraw.ts        # THE WATER as OUR renderer draws it (X4.6d): a body
                        #   its grid or its far quad, a range of
                        #   one index buffer; the shared block, a group 0 of its own
                        #   (the six shadow maps), each body's block, bed-depth
                        #   texture and group 1, the two samplers; the foam ours
                        #   (TextureMaker, X5.4d), a cube is read where it lies
    waterProgram.ts     # Its program (X4.6d): WATER_SHARED, WATER_BODY, the three
                        #   textures, the frame's block with the water's own names
                        #   renamed out of it, the prefix of the frame's textures
    NearestRun.ts       # THE ONE RUN (X4.6d): the zones, the blades and the water
                        #   in Babylon's one nearest-first order, at one point,
                        #   first of ours at "beforeAlphaTest" but the backed
                        #   panes; three lists merged, a tie to the mesh made
                        #   first; the keys Game.nearestPull's
    GlassDraw.ts        # A ROUND'S GLAZING as OUR renderer draws it (X4.6e): a
                        #   draw a pane group under its own world matrix, the
                        #   backed ones nearest first ahead of everything of ours
                        #   at "beforeAlphaTest", the see-through ones in the
                        #   back-to-front run; a probe's recipe and its cube read
                        #   where the bake left it; a break's collapse written
                        #   into its buffer.
    GiCompute.ts        # THE IRRADIANCE VOLUME'S GPU HALF as OUR renderer's
                        #   (X5.1b), Babylon's ComputeShader/StorageBuffer/
                        #   RawTexture3D ported exactly but for the readiness
                        #   gate (the pipelines only; Babylon's also waited for
                        #   the bound cloud field, ready at creation today):
                        #   five pipelines asked at
                        #   construction ("the irradiance volume" on
                        #   Game.roundPipelines), seven buffers, seven 3D textures
                        #   (OwnTextures the frame binds) and their sampler, the
                        #   bind groups, the history's clears, the dispatch
                        #   GiVolume ARMS recorded by a LATE prepare pushed after
                        #   ProbeBake's (registration order is the whole of the
                        #   bake-before-dispatch order), an armed frame with no
                        #   prepare dropped and thrown in DEV (logged once in
                        #   production), every retired resource destroyed
                        #   after the submit (FrameHost.afterSubmit). The cloud
                        #   field the host's, with the host's sampler
    GlowBlur.ts         # THE GLOW'S BLUR AND BOX FILTER as OUR draws (X5.2b),
                        #   each in a pass of our own on the glow's targets
                        #   (Renderer.glowBlurPass, FrameTargets, X5.4e):
                        #   a pipeline a compiled kernel width (declared at
                        #   construction, "the glow's blur" on
                        #   Game.roundPipelines; a DPR change's new widths the
                        #   one exception to the seal, the blur skipped — no
                        #   bloom — ~3 frames while they compile, where Babylon
                        #   drew it: a live difference the owner accepted),
                        #   Babylon's quad as a vertex and an index buffer,
                        #   Internals and a LeftOver block a pass, the source
                        #   read through its own view and the glow's sampler. Babylon's pipeline state field for field
    PostChain.ts        # THE POST CHAIN'S HOST (X5.2c1): an ordered list of
                        #   DECLARED stages (PostStage: program as compiled,
                        #   block and fill, extra bindings, the input's sampler,
                        #   active(), point-wise or neighbourhood) — the
                        #   WHOLE chain since X5.2d: the ink, FXAA, the shafts
                        #   (a stage a rung), the blur and the grade — routed
                        #   a pass per active stage in list order, the first
                        #   reading the frame, the last given the canvas
                        #   (canvasTargets) and any other a pool target
                        #   (POST_TARGETS), begun by a PostPassOwner
                        #   (render/ChainPasses.ts, X5.4f) and ended here;
                        #   Babylon's quad, Internals,
                        #   each stage's block, sampler, pipelines and groups;
                        #   "the post chain" on Game.roundPipelines
    ParticleDraw.ts     # EVERY PARTICLE FIELD as OUR renderer runs it
                        #   (the ash): one list in creation
                        #   order, Babylon's GPUParticleSystem ported exactly —
                        #   random textures at create, seeds at
                        #   the first update, the ready gate, the clock (the
                        #   scene's animation ratio), the update dispatched
                        #   into the prepare encoder (no pass split), the draw
                        #   reading the buffer the update READ, at "particles";
                        #   enabled, scene.particlesEnabled's twin; the
                        #   harness's preWarmStep
    ParticleField.ts    # One field's CPU half: its settings, its life, its
                        #   clock and its emission, Babylon's line for line
    particleProgram.ts  # Its programs: the update and the draw at both blends,
                        #   the draw's group and blocks, SimParams' offsets
    FadeDraw.ts         # The FADING pools as OUR renderer draws them (X4.6e):
                        #   every spark, dust disc, scorch and blob shadow, a
                        #   draw an instance of its kit, and a spark's bloom in
                        #   the glow's mask; each material's state, and the
                        #   two opacity maps, ours since X5.4d (TextureMaker's)
    fadeProgram.ts      # Its program (X4.6e): FADE_BLOCK (the colours and the
                        #   fog band), the opacity map, the geometry and each
                        #   drawn fade's world, look and bloom; four variants
    FarthestRun.ts      # THE BACK-TO-FRONT RUN (X4.6e): the see-through panes
                        #   and the fades in Babylon's one transparent order, at
                        #   "beforeBlended", and the sparks'
                        #   blooms in the mask; the order Game.farthestPull's
    grassProgram.ts     # Its program (X4.6c): the field's block and mask (one
                        #   group 1), the two geometries, the frame's block with
                        #   the field's own names renamed out of it, the blades'
                        #   and the turf's state, TURF_BLEND
    StormSkyDraw.ts     # THE SKY'S DRAW: a STORM, a MOONLIT night, an ERUPTION or a
                        #   FAIR sky (SkySpec): its noise tile
                        #   and its strokes, made once a session, one triangle at
                        #   the far plane, and the pass that writes its
                        #   shadow and its beams into Sky.cloudShadowMap every
                        #   frame. ready is what the building card waits on for it,
                        #   onFailed whom one that cannot be made is told
    PoolDraw.ts         # The effect POOLS' pieces as OUR renderer draws them
                        #   (X4.4b), one draw-set of these for the tracers,
                        #   brass and thrown and laid bodies, one for the
                        #   bullet marks, and (X4.4c) one for the DEBRIS —
                        #   every glass shard (its kit's vertices rewritten on
                        #   every cut, `rewrite`) and rubble chunk: the kits on the GPU once (padded to
                        #   the widest), each frame's pieces as instances by
                        #   the bodies' plain programs — a rank's cel segments
                        #   one draw, its unlit ones another, those again into
                        #   the glow's mask after the visors — off what
                        #   Game.drawPieces/drawMarks commit and the order and
                        #   bloom the prepare pulls (the marks' instances
                        #   themselves sorted, Game.markPull); the cel
                        #   pipeline at the recipe's depth bias (the marks');
                        #   installed AHEAD of the hulls, as Babylon's queue
                        #   drew the pools; pipelines asked once a session, a
                        #   failure the round's; installed for a round
    viewProgram.ts      # The WEAPON's programs (X4.3c): the cel stage and the
                        #   emissive palette's over a viewmodel segment — a
                        #   draw ONE segment, an instance the draw, its matrix
                        #   read whole — the emissive stage's twin in the
                        #   glow's mask, one vertex module for both, and the
                        #   two blended ones (X4.3d): the glass's pixel over
                        #   that vertex module, and the kit card's stage over
                        #   its texture
    ViewDraw.ts         # The player's own WEAPON as OUR renderer draws it
                        #   (X4.3c, X4.3d): every viewmodel segment on the GPU
                        #   once, a draw a segment in the order Game.drawView
                        #   hands over, at group 0's "afterGroup": the kit
                        #   card first (ALPHA_REPLACE_COLOR's factors, depth
                        #   always and written, its canvas uploaded once a
                        #   paint), the opaque parts in Babylon's group-1 sort,
                        #   the glasses last (ALPHA_COMBINE, no depth written,
                        #   back to front); a block and group a cel recipe, the
                        #   weapon's emissive table, the glass table, the lit
                        #   ones into the glow's mask at the bloom the prepare
                        #   pulls; installed for the SESSION (the kit screen
                        #   covers the menu), a failure the round's while one
                        #   stands
    BodyShadowMap.ts    # The moon's BODY map as OUR texture (X4.1c): made
                        #   cleared to lit, drawn whole from the proxies
                        #   BodyShadows hands it each frame it updates
                        #   (recorded ahead of the frame's passes), cleared on
                        #   the same next frame by an update holding none (at
                        #   once, into the host's encoder, in a state that
                        #   prepares nothing); OwnTexture for our
                        #   frame (Babylon's wrap went at X5.4h); its pipeline
                        #   asked once a session, a failure told to the
                        #   round's failure (Game.worldFailed)
    lampDepth.ts        # The lamps' DEPTH program (X3.6b): LocalShadows'
                        #   localShadowDepth (Babylon's, deleted at X5.3d)
                        #   ported — a face's perspective offset
                        #   into its tile, the radial distance, the off-face
                        #   discard — as a static face over the world's
                        #   arrays (and its scatter twin) and as the proxy
                        #   box; MAX_TILES; faceInputs, a face as the
                        #   view-projection its casters are culled with
    LampAtlas.ts        # The lamps' atlas as OUR texture (X3.6b): made at
                        #   the far value, and each frame LocalShadows hands
                        #   it (AtlasWork) recorded ahead of the frame's passes
                        #   — tiles cleared by a copy, a pass a static face
                        #   off WorldDepth at a cull slot of its own, one
                        #   instanced proxy pass; OwnTexture for our frame
                        #   (Babylon's wrap went at X5.4h); casters it cannot draw
                        #   (their build, or the proxies' pipeline, asked once
                        #   a session) tell the failure handed with them (the
                        #   handover fails the world)
    emissiveWorld.ts    # The emissive palette as WE draw it into the main
                        #   pass (X3.6e) and a probe's faces (X3.6c), one
                        #   program, and the glow's mask (X3.6d, the
                        #   GLOW_MASK fragment): its block (palette, fog band,
                        #   glowColor LAST — one buffer serves both), its
                        #   geometry (positions, slots), EmissiveRecipe and the
                        #   program, the palette's one body — its only draw
                        #   since X3.7c
    cubeMips.ts         # A cube's MIP CHAIN as WE make it (X3.6c): each level
                        #   of each face from the one above, Babylon's
                        #   generateCubeMipmaps filter for filter; a pass and
                        #   bind group per face per level, kept with the cube.
                        #   A 2D texture's chain too, its one layer the one
                        #   face (TextureMaker, X5.4d)
    TextureMaker.ts     # THE TEXTURES THE GAME MAKES FOR ITSELF as OURS
                        #   (X5.4d), each as Babylon made it, read off the
                        #   device: a painted canvas (Picture — the grounds,
                        #   the motes, the puff, the
                        #   scorch, the blob), raw texels (the cloud field, the
                        #   no-cloud texel, the lit texel) and the foam decoded;
                        #   rgba8unorm/rg8unorm, usage 23, Babylon's flips, mip
                        #   filter (CubeMips; a mipped texture has no view until
                        #   its chain is recorded) and samplers (SAMPLING,
                        #   anisotropic); a picture made once; a released
                        #   texture destroyed after the frame's submit, and
                        #   every texture it made (held weakly) at once by
                        #   dispose, a lost device's teardown (X5.4i)
    ProbeBake.ts        # The reflection bake as OURS (X3.6c): the cube pool
                        #   (never destroyed, COPY_SRC; each a ProbeCube that
                        #   ReflectionSystem indexes), each released probe's six
                        #   faces — Babylon's looks and projection, the probe's
                        #   eye PASSED in the bake's own frame, a slot each in a
                        #   probe VIEW of the main pass's culls (PASS_PROBE,
                        #   sphere reach, own blocks left out) — then its mips,
                        #   recorded late in prepareEncoder, perFrame a frame;
                        #   decides nothing; a world it cannot draw (its
                        #   view, or the mips' pipeline, asked once a session)
                        #   tells the failure handed with it (the handover
                        #   fails the world). The only bake since X3.7c
    WorldGlow.ts        # The emissive palette's share of the glow's MASK as
                        #   OURS (X3.6d): drawn FIRST in the glow's mask pass
                        #   (Renderer.addGlowMask), from the main view's culls
                        #   (WorldBlocks.glowView), a pipeline a bias, no depth
                        #   written, LEQUAL against OUR main pass's palette
                        #   (X3.6e); this frame's verdict (drawing), made in a
                        #   prepare off Game's rules (GlowWorldRules, pulled) —
                        #   a frame not ours has no palette bloom, never
                        #   Babylon's; the bloom colour written when it moves;
                        #   decides nothing about what blooms, owns no mask;
                        #   a world it cannot draw (no view, a failed mask
                        #   pipeline, a refused mask pass) tells the failure
                        #   handed with it (the handover fails the world)
    WorldShadows.ts     # The world's four directional maps as OUR textures
                        #   (far, near, foliage, flash): made cleared to lit,
                        #   drawn when ShadowSystem asks, recorded ahead of
                        #   the frame's passes; OwnTexture for our frame
                        #   (Babylon's wrap went at X5.4h); casters whose build
                        #   fails tell the failure handed with them (the
                        #   handover fails the world); held on every rung
    scatterList.ts      # The scatter's draw (X3.5b): a survivor's 16-byte
                        #   ENTRY, an index = top bit + slot * stride +
                        #   corner (listStride: a cluster's most indices),
                        #   the 16-bit source and its read, as WGSL; a zero
                        #   entry draws nothing
    scatterCut.ts       # The scatter's half of WorldBlocks' cut: the
                        #   instance cull's tables built group by group
                        #   (ScatterTables — clusters, records, ranges, the
                        #   16-bit source, each instance's sphere), the
                        #   instances' transforms, and the budget a cut is
                        #   held to (partRecords, listPast, sourcePast)
    WorldBlocks.ts      # The map's block, landform and scatter drawn by US:
                        #   one GROUP per recipe a layer (its scatter parts'
                        #   arrays first, then its surfaces'; one material, one
                        #   pipeline), the map cut once (finish), ONE plain
                        #   drawIndexed a group and ONE plain draw of its
                        #   scatter to the CPU's bound (none at 0), ahead of
                        #   group 0's alpha-tested meshes —
                        #   the palette (whenever there is one), blocks,
                        #   scatter, landform — the scatter's pieces cut out
                        #   of the blocks; what it will never draw (a failed
                        #   pipeline, a part it cannot draw, past the list's
                        #   budget) goes to onFailed as it lands, a group
                        #   whole; stop() for good. The PALETTE layer
                        #   (addEmissive, a group a material: the main pass
                        #   by the bake's pipelines, mainPalette, asked once
                        #   at the cut, whose failure fails no group but
                        #   tells onPaletteFailed; the probes' bake; the
                        #   glow's mask, which draws only the groups that
                        #   glow — a noGlow surface's group apart),
                        #   cut last, inside the main view's count (the HELD
                        #   casters' layer went at X4.4d, reached by no
                        #   build); each surface and part carries its passes
                        #   (and its block), finish builds the map's
                        #   WorldDepth when asked, probeView a probe bake's
                        #   view of the culls and glowView the glow mask's
                        #   (the main view itself), drawn by the same code
                        #   (DrawView, groupsFor, drawPalette, drawableIn by
                        #   pass bit)
    clusters.ts         # cutClusters: a surface cut into short runs of
                        #   one piece's triangles, each with its box and how
                        #   the wind can move it (BABYLON_EXIT.md X3.3b) — an
                        #   unpieced surface (the landform) as one NO_PIECE
                        #   span; withoutPieces, a surface with pieces cut out
    InstanceCull.ts     # The scatter's GPU cull, beside ClusterCull and on
                        #   its terms (X3.4b): reach, size gate, frustum per
                        #   instance sphere, then each kept instance's clusters
                        #   against the frustum (X3.5b); the kept (instance,
                        #   cluster) records scanned NEAR-FIRST into each
                        #   group's run of one LIST of 16-byte entries,
                        #   cleared ahead of each dispatch; each range's BOUND
                        #   on its survivors computed on the CPU off the same
                        #   uniform words (the instance test replayed, widened,
                        #   over a set's runs), and its ONE plain draw to it
                        #   (drawRange, empty) — never fewer than the GPU
                        #   keeps; the last pass dispatched direct, its threads
                        #   past the work list's length returning at once.
                        #   Nothing drawn or dispatched indirect
    depthOnly.ts        # The pixel stage of a draw that is there for its DEPTH
    ClusterCull.ts      # The GPU cull, a VIEW of a map's tables (the main
                        #   pass's uploads them; a shadow map's and a probe
                        #   bake's read them), recorded into the host's encoder
                        #   ahead of the draws (inside gpu.frame; pipelines from
                        #   PipelineCache) — pass mask, reach, size gate,
                        #   frustum, and a probe view's two tests (the reach to
                        #   a surface's sphere, its own blocks left out by the
                        #   blockKey a cluster carries), as CullInputs — the
                        #   size gate never drops a PASS_GLOW cluster;
                        #   survivors scanned NEAR-FIRST (by surface) into the
                        #   index buffer, cleared first so the rest of each
                        #   group's range is triangles of no area (never
                        #   indirect). ReachGate, BlockBox, CullMode and
                        #   CullDiagnostics (?nocull, ?nofrustum, ?cullcheck);
                        #   CullUniform, a slot a dispatch in one submit
    PassTimer.ts        # ?gpu's timer of our compute passes (gpu.cull):
                        #   timestamp writes on each cull's pass, summed, one
                        #   reading in flight, mapped the frame after its
                        #   submit; handed to the prepares as PassTiming
    CullCheck.ts        # ?cullcheck: a cull's verdicts and the uniform block
                        #   the GPU read, copied out about once a second and
                        #   replayed on the CPU; the probe's read forms counted
                        #   against it, its echoes and the record table
                        #   compared, and a SEND line to read down a phone.
                        #   For a device nobody here owns; reports through
                        #   CullReport
    wgsl/
      preprocess.ts     # #include and the #ifdef family over a define set —
                        #   the subset a shared body may use; anything else is
                        #   REFUSED by name. stripComments, which runs first
                        #   (includes.ts ran it over Babylon's, until X6.1c)
      assemble.ts       # Declarations as DATA, and assembleFragment and
                        #   assembleVertex: plain WGSL with explicit
                        #   @group/@binding, uniforms.<name> routed to its
                        #   block, strided arrays read via .el, and Babylon's y
                        #   flip for the kind of pass; a PULLED vertex stage's
                        #   attribute reads out of storage, its instance index
                        #   where it is drawn instanced, and a FLAT varying.
                        #   firstBindings, the one numbering rule a bind group
                        #   is built by
      layout.ts         # blockLayout: a uniform block's byte offsets and
                        #   strides by WGSL's rules, from the same data; the
                        #   guard rule assemble.ts shares
      clusterCull.ts    # The cull's WGSL — cullClusters, prefix, scatter —
                        #   and the record layouts ClusterCull uploads;
                        #   CULL_DECLARATIONS, the uniform as words and the
                        #   records as whole vec4s, both culls' and the probe's;
                        #   writeCluster, the cluster record as both hosts
                        #   write it; the pass bits and LIGHT_SOURCE (the
                        #   palette's, never size-gated, in the main pass and
                        #   the mask; it was PASS_GLOW's until X3.7b);
                        #   blockKey and the ONE
                        #   parse of a "bx,bz" key (blockCoordsOf,
                        #   blockKeyOf) the probe view's exclusion reads
      instanceCull.ts   # The instance cull's WGSL — cullInstances,
                        #   cullRecords, prefix, expand — and the record
                        #   layouts InstanceCull uploads; the plane slack the
                        #   CPU's bound reads too, and expand's workgroup its
                        #   direct dispatch is sized by
      cullProbe.ts      # ?cullcheck's probes: each cull's test re-run with
                        #   its inputs read each way they have been declared,
                        #   one bit a form, over the cull's own buffers (the
                        #   size gate skipping PASS_GLOW, as the cull does),
                        #   and what the shader read echoed out
```
