# Deaths: the one physics engine, and the death cam

Havok's only appearance in the tree — what a ragdoll may and may not touch, and
why there is nothing standing behind it — and the four seconds after the player
is killed. Split out of [`CLAUDE.md`](../CLAUDE.md), which keeps the summary;
this file is the contract for `PhysicsWorld`, `havok.ts`, `poseView.ts`,
`RagdollSystem`, `DebrisSystem`, `BlastDebrisSystem` and `DeathCam`.

## Havok is required, and the boot screen is where that is enforced

`main.ts` awaits `loadHavok()` and hands the instantiated module to `Game`,
which hands it to `PhysicsWorld`'s constructor. A rejection is a boot-screen
failure message of its own, beside the WebGPU adapter probe's — the game does
not start.
So there is no state anywhere below in which physics has not arrived, and
nothing has to ask.

**It was optional and the optional version is what this replaced.** The WASM was
fetched from inside the `Game` constructor and never awaited, so every falling
thing needed a second way to fall: `Bot`'s collapse tween for a body, a scripted
ballistic arc for a burst of shards, `animateSoldier`'s `dead` arm to pose the
first, `death.collapseTime` to time it, a `ragdolls` setting to choose between
them, and a `PhysicsWorld` that could stand up, tear down and stand back up
mid-round. What it bought was a case that does not happen: the binary is
precached with the rest of the build, and a machine that cannot get 2 MB of
WASM is not going to run a WebGPU shooter either. What it cost was two code
paths for every death, one of them exercised only where nobody was looking.

**Do not reintroduce a fallback.** If the engine is a problem the answer is that
the game does not start, which is a sentence on the boot screen rather than a
second renderer for corpses.

## The engine is a system of its own, and owns no bodies

`src/systems/PhysicsWorld.ts` holds Havok's world, the map as one static body
per 48 m block, the fixed-substep clock and the table of every client body
(`WorldBody`). With `src/systems/havok.ts` — the raw `HP_*` API in one dialect
— it is the only place `@babylonjs/havok` is reached, and `update` is the only
place a step is taken. It has three clients — `RagdollSystem` for corpses,
`DebrisSystem` for the shards a broken pane throws, and `BlastDebrisSystem` for
the rubble a blast tears out of the ground — and all three are handed it by
`Game` in their constructor, which is the `BattleSystem`←`CombatSystem`
precedent in `CLAUDE.md`: injected, never imported system-to-system. **The
three pools are one budget** (96 corpse bodies — eight corpses of twelve bones
— 48 shards and 30 chunks: 174) and want raising together or not at all.

**It was `RagdollSystem`'s privately, and the split is not tidiness.** Two things
made a second consumer impossible rather than merely awkward, and both would
have failed silently:

- **The step ran only while a corpse slot was unfrozen.** A shard would have sat
  motionless whenever nobody was dying. That test is now a register: each client
  answers `physicsActive()` and the engine advances if anybody says yes, so a
  quiet round still costs nothing at all.
- **The engine was a private field** — Babylon's plugin on the scene, then —
  so the alternative was a second `enablePhysics` on the same scene, which is
  not a second world but the same one with two owners.

There was a third and it is now moot: the ragdoll SETTING called `clearWorld()`,
so glass would have fallen through the floor for anyone who turned corpses off.
That setting is gone with the fallbacks it chose between, and the teardown it
abused belongs to the map alone — `setMap` is its only caller, which is why the
client hook is named `worldCleared` rather than `physicsStopped`.

Two things stayed with the clients rather than moving. `afterFirstStep` — the
teleport read-in, one substep into a frame and no further — is per client
because each owns its own freshly-spawned bodies. And the pool each builds is
its own, built in its own constructor now that the engine is up before either
system exists, for the reason both are built up front at all: a shape or a
constraint made at the moment it is wanted is a hitch on the worst frame
available.

**Collision groups are allocated in one place.** Bit 0 is the world's; slot `i`
of the ragdoll pool takes `1 << (1 + i % 30)`, so bits 1 through 30; and
`DEBRIS_GROUP` is bit 31, shared by every shard and masked to the world alone —
shards must not shove corpses (a body knocked over by falling glass is a corpse
DECIDING something) and shard-on-shard buys a pile nobody looks at for a solver
cost quadratic in the burst.

## Havok, called directly — and a pose is seven numbers

**There is no Babylon plugin between the game and Havok** (`BABYLON_EXIT.md`
X2.4). `@babylonjs/havok` is a standalone WASM with its own API and Babylon's
`HavokPlugin` was a wrapper over it; the four files that used the wrapper now
make its raw calls, and **the bar they were ported to is BITS**: the same `HP_*`
calls, in the same order, with the same values. `havok.ts` is that dialect —
the handle types, the `[Result, value]` unwrapping, the enums, and each method
naming the plugin method it replaces, down to the READS the plugin made beside
a write (the mass properties rebuilt off the shape before a mass is laid over
them, the other half of a filter read back before it is set). Two things the
plugin did are kept on purpose and both are findings: no world shape has a
material, so Havok's default friction of 0.5 wins every pairing by MINIMUM
(`FINDINGS.md` 53), and a corpse's impulse lands before its teleport
(`FINDINGS.md` 57). **Nothing sets a speed limit** — Havok's defaults are what
every tumble was tuned under, and 57's 100 rad/s is one of them.

**The world is `PhysicsWorld`'s own** — `HP_World_Create` and its gravity, no
query collector (nothing casts against it: every ray is `RayWorld`'s) — and
**there is no Babylon physics engine at all** (`scene.getPhysicsEngine()` was
null until `BABYLON_EXIT.md` X6.1h deleted the scene). **The step is `death.substep` and it is honoured**, which it was not
before: the engine `enablePhysics` built reset the plugin's step to its own 1/60
straight after it was set, and `death.substep` is 1/60, which is why the port
moved no bits.

**A substep is the plugin's `executeStep`, written out** over every client body
in CREATION order — the corpses' bones (built first), then the shards', then
the chunks', which was the plugin engine's own list, and creation order is
handle order, which the solver walks. Every pending TELEPORT first
(`HP_Body_SetQTransform` from the body's pose, raw and unnormalised), then
`HP_World_SetIdealStepTime` and `HP_World_Step`, then every DYNAMIC body's pose
read back with `HP_Body_GetQTransform` — position `+ 0`, which turns Havok's
`-0` into a `0` as the plugin's floating-origin addition did, and the
quaternion as Havok holds it. Static bodies are never read back, because the
plugin's `disableSync` was true exactly while a body was static.

**A body's pose is `WorldBody.pose`: seven numbers in a `Float64Array`**,
`[px, py, pz, qx, qy, qz, qw]`, and it is exactly what the plugin's node was to
it — the plugin teleported from an unparented node's raw `position` and
`rotationQuaternion` and synced back into the same two, so the array is those
seven numbers, read and written the same way. A client PLACES a body by writing
the pose and turning `teleport` on (read at the next substep, not when it is
set: a frame that takes no substep keeps it pending, and the client's
`afterFirstStep` clears it), or parks one through `PhysicsWorld.park`, which
writes it into Havok at once. **`PhysicsWorld` reaches no node, no mesh and no
scene**, and `scripts/check-babylon-free.mjs` holds it there beside `havok.ts`.
The floor is handed to it as DATA for the same reason —
`GameMap.terrainGeometry`, the terrain colliders' own vertex and index arrays —
and the mesh shape it builds is the plugin's to the bit: each coordinate
`x + 0` (the plugin's scale-by-one arithmetic, whose only effect on a finite
number is a `-0` made `0`), every triangle reversed for Babylon's left-handed
winding, and the bucket keyed off the bounding box's centre computed as Babylon
computed it, because a 48 m patch's centre can land exactly on a block edge.

**What a body is DRAWN as is its client's VIEW, composed from the pose — and
since `BABYLON_EXIT.md` X4.4c no client writes it onto anything.**
`src/systems/poseView.ts` is where the two meet: `parkedPose` is the plugin's
read when a body was created on a node standing parked (its world matrix
computed, so float32, then decomposed — `[0, y, 0, 0, 0, 0, 1]` exactly, and
every pooled body is created at it), `PosedPiece` and `writePosedDrawing` are a
debris piece's drawing composed off its pose (`computeWorldMatrix`'s arithmetic
on the pose's position and quaternion and the piece's scale, `src/math`, bit
for bit), and `storePose` and `parkPose` are the placing and parking the
clients would otherwise each spell out. Nothing lags the step, because the
drawing reads the pose itself when the frame is drawn:

| client | drawn as | when the drawing reads the pose |
| --- | --- | --- |
| `RagdollSystem` | the rig's JOINT, posed off the bone's pose array itself (`Joint.pose`), and at a freeze off the slot's copy of it (`Bone.still`) | at every compose of the joint; `freeze` copies it before the park, and the sink lowers the copy |
| `DebrisSystem` | a shard: an instance of its own kit in our renderer's debris draw (`render/PoolDraw.ts`), its vertices rewritten on every cut (`onCut`, `PoolDraw.rewrite`) | once a frame, as `Game.drawDebris` composes it after the cull |
| `BlastDebrisSystem` | a chunk: an instance of its box's kit in the same draw, in its surface's paint | the same |

Until X4.4c the two debris views wrote the pose onto a MESH — the plugin's sync
write onto an unparented node's raw `position` and `rotationQuaternion`, when a
burst placed a piece, last in the client's `update` and at a release — and
Babylon drew that; every one of those writes followed whatever had moved the
pose, so the pose as the frame is drawn IS what the mesh held
(`plans/physics-ref/clients.mjs` digests each piece in the bytes its mesh gave,
and its banks hold either side of the step).

**Three readers outside a client read the drawing, and the order is what keeps
them right**: `shadowFor` reads the corpse's torso joint, the death cam anchors
on its chest joint, and the render draws all of it (the debris through
`Game.drawDebris`). All three come after
`Game.stepAftermath` (the engine, then its three clients' `update`s, with
nothing between), so there is no point in a frame where a body has moved and
its drawing has not. A new reader that runs between `physics.update` and the
clients' `update`s would see last frame's picture. **Each piece is size-gated
on the sphere it is drawn with, composed this frame** (`poseView`): Babylon's
gate read stale bounding spheres — a chunk's at the park, a shard's at the
origin where `cut` rebuilt them — and latched on them, so no rubble was ever on
screen in a round and a glass shard far from the map's origin often was not.
X4.4c kept that byte for byte; the owner's decision of 2026-11-01 dropped it on
purpose, in its own commit. **One thing the views draw faithfully and is wrong
anyway**, older than the port and left alone by it: a shard or a chunk does
not actually sink — the sink lowers a pose that the next substep writes back
over (`FINDINGS.md` 59).

**`plans/physics-ref/` is the oracle and it grades two things.** `drop.mjs`
drops sixty-four free boxes on every map and hashes where they come to rest —
the static world. `clients.mjs` plays a fixed script of corpses, bursts and
rubble through the three real clients and hashes every live body through
`HP_Body_GetQTransform` — the bodies — and, since the poses left the nodes, a
digest of everything the three clients' views are drawn off (each corpse
bone's pose in the bytes its proxy node gave until `BABYLON_EXIT.md` X4.1b,
shard and chunk meshes — their pieces, in the bytes a mesh gave, since X4.4c — the stand-ins' rig roots and joints — ours since X4.1a,
digested in the bytes a node gave, a posed joint naming the pose it is drawn
off — raw local transforms bit for bit) at the end of every frame. It also hashes EVERY pooled body every frame, parked ones
included, and fails any parked body that is not exactly at the park — a park
that rewrote a pose without telling the engine leaves a static box in the
street and is invisible to a hash of live bodies — and it clears and rebuilds
the static world twice before the script, requiring the Havok world's own body
count to be the map's plus the pools' 174 after each. X2.4 banked all of it on
the PRE-PORT tree (fb90b7d's `src/`, which `lib.mjs` still reaches) and graded
the port against that; **the banks are X4.1b's tree (f554b68) now**, and that
pre-port recipe holds only for a tree before X4.1b. A change that must move
nothing passes both on bits. **It was re-banked once, at X4.1b, and the
reason is the oracle's to keep**: a corpse's bones now start at the living
pose composed once rather than through the earlier bones' hand-offs, which
moved some spawn poses by one to four float32 ulps and the tumble after them
— and the node digest's rig half moved by construction besides (it hashes a
joint's own channels, which the old hand-off re-derived and a posed joint
leaves alone, and names a frozen joint's parent, now the slot's copy). With
the old spawn poses injected, the new path was graded identical on the
engine's every line first (`BABYLON_EXIT.md` X4.1b's note has the numbers),
and `clients.mjs --spawns-out=`/`--spawns-in=` is that injection, kept for
the next change that moves a spawn on purpose.

## Deaths

A killed bot falls under that engine (`src/systems/RagdollSystem.ts`), and so does
the stand-in body the death cam stands up. It buys nothing but the fall:
**nothing here feeds navigation, cover or hit detection.** A corpse is not in
`NavGrid`, not in `ObstacleField`, not in `hittablesAgainst`; bots walk through
bodies and rounds pass through them. Do not "fix" that by feeding corpses into
`ObstacleField`, whose buckets are baked at map load and change for exactly one
reason that is not this one (see `BoxSpec.glass`).

**There were five refusals and there is ONE.** The WASM not having loaded, the
WASM having failed and the setting being off are all answered by the boot gate
above; a full pool no longer refuses but evicts (see below). What is left is a
death past the map's body draw distance (`RagdollSystem.viewDistance`:
`FOG_WALL` until `installMap` pushes the map's `bodyDrawDistanceOf`, which
defaults to its `fogEnd`), and that number has to be exactly
where a rig stops being drawn rather than merely near it — because a body
refused where it is still drawn would stand where it died until `death.hideTime`, with the tween that used to
lay it down gone. `Bot.update`'s dead branch is what remains in the core: it
takes the body out of the world on the clock (`Bot.shown`, which the wire
carries as `deathProgress`) and poses nothing; on the page the rig
(`NetSoldier`) keeps the stance it was hit in and hides itself when that
progress reaches 1, unless a ragdoll owns its joints, in which case it stands
aside entirely — the rig stays drawn and nothing writes its root or its pose.
The simulation has not known a ragdoll exists since BABYLON_EXIT.md X2.2 C7,
and since X2.5c C4 the pool hears of every death the same way, off the wire
(`NetRoster.onDeath`), offline as in a match.

That tween was exempt from the pose-freeze LOD *because it was five property
writes*; **a ragdoll needs no such exemption**, because its joints are posed off
the bodies' own pose arrays (`Joint.pose`), whatever the LOD says.
Reading those two as one fact is what pinned the ragdoll gate to `lodFreezeDistance`
(35) and stopped anything dying across the square from falling over at all — a
marksman rifle's whole range. The two were never the same question, and the
distinction is why that gate may only ever be the distance a rig stops being
drawn (`NetRoster`'s; it was `lodDisableDistance` until X2.5c C5 took the
offline rig and both its LODs away).

**A crouch was a sixth refusal and is not one any more, and what bought it back is
the bone table.** A leg was ONE rigid 0.72 m bone oriented by the hip joint, which a
folded leg is nowhere near, so a body caught mid-crouch had to be refused and take
the tween that then existed — which meant the one stance a player holds while being
shot at was also the one stance that could not fall over. There was no pose that
fixed it either:
straight legs under lowered hips reach through the floor, and lifting the hips to
meet them is half a metre of pop on the frame of death. So the leg became three
bones — thigh, shin and boot, hung off the same hip, knee and ankle the crouch bends
— and the bodies take whatever pose the rig is already in. Measured on a body
killed at a full crouch: the knee is thrown holding its drawn 2.58 rad fold, keeps
it through the first steps rather than being snapped straight, and the corpse settles
on its side still curled. A standing body is unchanged — every joint within 0.06 m of
the floor's height, legs straight to 0.05 rad. Three things go with it and are the
part that is easy to get wrong:

- **A joint limit must CONTAIN the pose a body can be thrown in.** The standing pose
  is the zero of all three angular axes, and the knee reaches 2.58 rad from there;
  a range that stopped short would have the solver straightening a leg on the frame
  of death, which is the pop this feature exists to remove arriving through the fix
  for it. The ankle's -1.39 rad is likewise the DRAWN crouch's and not anatomy's.
- **A bone hangs off its parent bone, not off the chest.** `BoneLink.parent` is what
  says so and the pivot is in that parent's frame. Pinning a shin to the torso
  instead holds it at a fixed offset from the ribs and lets it swing there — a corpse
  whose knee is a second hip.
- **A corpse does not collide with itself**, because a folded leg lays the shin along
  the thigh and puts the boot inside it, and a body that shoved its own limbs apart
  on the frame it was thrown is worse than one that clips. Each pooled slot owns its
  bone shapes in its own collision group (bit 0 is the world's, slot `i` takes bit
  `i + 1`) — which is also why the shapes are per slot rather than one set shared by
  every corpse: the mask lives on the SHAPE, so sharing them could only turn every
  body's self-collision off together with every corpse-against-corpse one. Two
  corpses landing on each other still collide.

The four extra bones cost nothing measurable. One harness, run either side of the
split — a whole death's 150 substeps timed end to end, median of seven trials —
gave eight falling corpses 0.279 ms/step at six bones and 0.290 at ten, inside a
trial spread of 0.24-0.42. Those absolutes do not line up with the ones
`maxConcurrent` carries below and are not meant to: different harness, different
session, and headless absolutes are inflated anyway. The PAIR is the measurement.

**The gate is the BODY DRAW DISTANCE — the fog wall unless the map pulls it
in — and it is one number for everything that stops at it, the MAP's number.** Two systems gate on the same distance for the same reason
(there is nothing to see past it): `NetRoster`, where a rig stops being drawn —
every body the page draws comes off the wire, offline as in a match — and
`RagdollSystem.viewDistance` here, one metre past which the solver would be tumbling
something nobody can see. There were three while the offline page drew its own
bots — `BattleSystem`, then `BattleView` once the rigs left it, until X2.5c C4.
`BattleSystem` wrote its own `78` out by hand before any of this, which is how
the ragdoll gate came to be keyed off an unrelated LOD.

What each of the two now holds is a FIELD that `Game.installMap` pushes one
resolved distance into, and `FOG_WALL` in `config/fogWall.ts` is what they carry
before a map is installed. It used to be the answer, with a dev warning when a
map's `fogEnd` disagreed — and the disagreement is now the point: Coldharbour
has no fog wall at all, sees 480 m, and a body vanishing at 78 there would
vanish in plain sight. `config/fogWall.ts` is still its own module, though its
original reason has gone: `config/bots.ts` read it for a `death.maxDistance`
that nothing ever read — this field was always the gate — and the key was
deleted after BABYLON_EXIT.md X2.5c. It stays a module because it is not a
section of `CONFIG` and `index.ts` holds imports only.

**That distance is the map's `fogEnd` until the map states an
`EnvironmentSpec.bodyDrawDistance`, and the pinning survives it because the
resolution happens ONCE.** `bodyDrawDistanceOf` is the only reader of that
field, `installMap` calls it once and pushes the result to both, and it is
clamped to `fogEnd` — so this gate is still exactly where the rig stops being
drawn, whichever of the two numbers decided that. It is `ENGINE_UPGRADE.md` S8,
and what it is for is a map with no weather: at 480 or 520 m these two gate
nothing at all, and every rig on the map is drawn at every moment. A map that
pulls them in trades a body FADING out in clear air for the draws (since
`BABYLON_EXIT.md` X4.1e the drawing ramps a body out over the last tenth of the
distance, ending one measure-radius short of it, so neither gate pops — `docs/rendering.md`,
"The bodies, ours") — which is a map author's call and never this system's,
which is why nothing here has a number of its own. **A corpse is still MEASURED
at its root**, which stays where it fell (it only sinks) while a blast throws
the torso 1-4 m: that is what keeps the fade's zero inside the roster's switch
for a corpse too, so a torso measure owes the switch the same point.

**A full pool EVICTS rather than refusing, and `takeSlot` is three tiers deep**: a
free slot, then a sinking one, then the OLDEST corpse. Only the last costs anything,
and it is the corpse nearest its own sink and so the one with least left to lose.

This was the death cam's private exception, passed as a `priority` flag from the one
wiring site allowed to pass it. A bot's corpse is one of sixteen; the player's is the
sole subject of a four-second shot, and a slot is held for the whole `sinkStart`
(5 s), so a handful of nearby deaths inside five seconds — which is what a firefight
the player lost looks like — locked the pool and spent that shot on a body standing
to attention. Measured at the time: a corpse 0.65 m from the camera refused outright,
and accepted on the same offer once the four bot corpses had aged past `sinkStart`.

**It is everyone's now because a refusal has nothing to fall back to**, and taking
the OLDEST is what keeps that safe rather than arbitrary — it protects the death
cam's body for free, since that body is the freshest in the pool for the whole four
seconds the camera is on it and is therefore the last one an eviction can reach. What
this gives up is `GrenadeSystem`'s "refuse rather than steal a live slot", and it
gives it up knowingly: a corpse yanked mid-tumble is a pop, but so is a corpse that
never fell, and under a pool eight deep only the second one actually happened.
`DebrisSystem` still keeps the old rule, because a burst that never played is a
window that broke without a flourish and nobody can point at it afterwards.

**`maxConcurrent` is what bounds the cost, and it is measured, not reasoned.** Eight
falling corpses are 0.121 ms/frame against the whole roster's AI at 0.39–0.42 ms in
the same run — taken on the six-bone body, and the leg split that followed did not
move it; a settled one is 0.0004 ms because the engine is not stepped at all, and
unused slots are free (four corpses cost the same in a pool of four and a pool of
eight). Raising the DISTANCE is what makes the pool busier — raise the two together.
FINDINGS #8's older 1.37 ms for four does not reproduce; see the note there.

- **Nothing steps physics but `PhysicsWorld`, and nothing ever steps it from a
  frame.** Babylon stepped a scene's physics from `scene.animate()`, which nothing
  called since `BABYLON_EXIT.md` X5.4g (our frame, `core/SceneFrame.ts`, ports the
  animation ratio the particle fields' clock reads; it called `scene.animate()`
  from X5.4f, and the scene's render before that), and a frame is drawn in every
  state — so a frame-driven step would leave corpses tumbling under the pause
  card, under the deploy map and behind the menu. `Game` held
  `scene.physicsEnabled` false until X6.1h, which deleted the scene: there is no
  scene and no physics engine on one, so the rule is now simply that no frame
  point steps the world. `PhysicsWorld.update` steps the world by hand and is called only from
  `Game.stepAftermath` — reached from the frames that simulate (`updateWorld`,
  and the netplay frame), which is what a pause already stops. Measured:
  bit-identical body position across 12 rendered frames while paused, corpses
  and shards alike.
- **Havok never touches a rig joint — it touches no node at all.** A bone's
  pose is an array, and since `BABYLON_EXIT.md` X4.1b the rig's joint — OUR
  hierarchy (`entities/rigJoints.ts`) since X4.1a — is POSED off it
  (`Joint.pose`): its world is that pose composed at unit scale, exactly as
  the unparented proxy node it hung on until then composed, and its own
  channels and its parent are not read while the pose is set. **There is no
  view to run and no hand-off either way**: `spawn` decomposes every bone's
  world off ONE fresh compose of the living rig, writes the poses and points
  the joints at them; the step moves the arrays and the drawing follows at
  the next compose. `freeze` copies each pose into the slot (`Bone.still`) and
  points the joint at the copy before the park overwrites the body's, so a
  frozen corpse is the pose it was drawn off to the bit; the sink lowers the
  copies and the root together (the root carries the body's MEASURE and the
  shadow packers' reach). The chest point a round's impulse lands on is the
  pose's position rounded to float32 plus the lift — what the proxy answered,
  composed. **The leak to fear is a POSE left behind**: a joint still posed
  takes its world from that array, so a bot respawns with that limb where the
  corpse lay — or, once the pool parks the body, a kilometre under the map —
  for the rest of the round, its root still updating underneath.
  `resetSoldierPose` clears it on every release. Until X4.1b it was a HOLDER
  (the proxy, the joint hung on it through a replay of
  `TransformNode.setParent` and handed back at the freeze the same way), and
  when the joints were nodes it was a leaked quaternion, which Babylon let win
  over the `rotation` `animateSoldier` writes.
- **`resetSoldierPose` is the authoritative restore, and `animateSoldier(rig,
  REST_POSE)` is not a substitute.** That call writes Euler channels and the rifle's
  place in the torso, and never a pose, a `scaling` or the
  position of any joint but `body` and `gun`. `RagdollSystem.release` calls the
  former on every rig it hands back, and `NetSoldier.reset` on every change of
  a slot's occupant. Until X2.5c C4 the offline page's `BotRig` called it too,
  on every new `Bot.life` — at any distance, and before EITHER of its writers
  posed the rig (`syncLife`, at the top of `follow` and of `catchUp`): a bot put
  back and killed inside one `battle.update` reached `catchUp` before any
  `follow` had seen the new life, and a reset left for `follow` landed after
  `RagdollSystem` had taken the joints, so the corpse stood to attention until
  it sank (the X2.2 review, reproduced live by forcing both in one frame) —
  since the rig left `Bot.spawn` with the rest of the drawing (BABYLON_EXIT.md
  X2.2 C7, checked live: a bullet death, a ragdoll, a respawn, no quaternion on
  any joint and the body animating again). Verified across three lives on one
  rig — a leak shows on life 2.
- **The map is registered as one static body PER 48 m BLOCK** — a container
  shape per block holding that block's collider boxes plus its terrain patch as
  a mesh shape (the floor has no `WorldBox`, hence `GameMap.terrainGeometry`,
  the terrain colliders as data), and Hollowmere is 35 of them. Built in
  `installMap` (the map editor's builds were skipped until X5.3c), and torn down body by body, container
  by container and leaf by leaf, or the WASM heap grows one map build at a time
  — measured flat at 193 bodies and 35 nodes across three rebuilds, and back to
  none on a teardown.
  **It was ONE body until `ENGINE_UPGRADE.md` S5b**, and what moved it is that a
  single compound is QUADRATIC in the shapes put into it: an `addChild` is one
  `HP_Shape_AddChild` and Havok rebuilds the container's acceleration
  structure on each, so 16,526 boxes cost 13.4 seconds where 5,929 cost 1.7.
  Bucketing turns `n^2` into `k(n/k)^2` and took those two builds to 682 ms and
  268. The shapes are unmoved — every bucket's node stands at the origin and
  every child carries the world-space transform it always did — and
  `plans/physics-ref/drop.mjs` is the oracle that says so.
  **A pane of glass is in it like any other collider and stays in it after it
  breaks**: this world is what a corpse and a shard land on, and neither decides
  anything, so a shard resting against glass a round took out is a cosmetic
  wrongness lasting a second — against rebuilding the compound on the frame
  somebody shot a window. **The 33–50 ms that argument used to quote is
  Coldharbour's 768 boxes and does not generalise**; at a large map the same
  rebuild is seconds, so the trade is only more lopsided than it was.
- **The knee and the ankle are bones and the rifle is not**, which is the same
  question answered twice: a bone is worth having where the RIG can already put the
  joint somewhere the one box could not follow. The crouch bends knees and ankles, so
  they earn one each.
- **The rifle is not a bone, and a corpse keeps it in its right HAND**
  (`SoldierModel.rifleInHand`, which the pool calls as it takes a body and
  `resetSoldierPose` undoes). Giving it a body drops it out of hands that cannot
  open, so the weapon falls away while two fists stay cupped around nothing;
  leaving it on the chest, where a living body carries it, stood it straight up off
  a man on his back. The hand is closed on the grip and stands as the rifle does at
  the moment of death, so nothing jumps, and from there it falls with that arm. The
  LEFT arm falls off it: each arm is two bones, and the shoulders' ranges are wide
  because the carried pose (both wrists solved onto the rifle) is a twist of up to
  1.5 rad that every range has to contain. **Both arms are solved EVERY POSE now** — the rifle
  kicks, lowers, is carried at a sprint and is canted through a reload — and the
  poser clamps the knee, the ankle and the neck inside their ranges, because a body
  can die at any point of a stride. Measured by killing a bot in each extreme pose
  (strafe both ways, sprint carry, crouch run, mid-reload, aim up at full twist): no
  joint jumps further over the first six frames of the fall than a standing death's
  do. **A hip is measured off the CHEST, so its range holds the waist as well**: the
  chest is bladed and twisted over legs that go another way (its yaw, 1.35) and a body on one
  knee leaning into its rifle is a fold of 2.3 rad. **Havok's 6DoF limits read in the
  rig's own sign**, a fold NEGATIVE: killed kneeling, the lead hip held its -2.02 and
  opened smoothly under [-2.5, 1.1], and jumped 1.3 rad in one frame under the mirror
  of it. The hips' ROLL ranges still look inverted by that rule — a positive
  `rotation.z` on the LEFT hip carries the boot INBOARD, and that side is the one
  given 0.8 — and only the pitch was measured; the gait keeps its sideways roll
  under 0.44 either way (`standLeg`'s `ROLL_MOST`), which is inside the narrower.
- **A corpse sinks; it cannot fade.** The cel shader writes alpha 1.0 outright and
  its materials are shared per COLOUR by `CelMaterialFactory`, so an alpha write would
  dim every bot on the map.

The pivots and joint limits live in `SoldierModel.ts` with the boxes they are
measured from, and the bone table (`RAGDOLL_BONES`) beside it in
`entities/soldierBones.ts` — measured off those same boxes, and moved out of the
rig only so a shadow's boxes can be had without loading Babylon (`BABYLON_EXIT.md`
X4.1c's review); `CONFIG.bots.death` owns the sim (impulse, gravity, damping,
corpse life). The impulse needs no new plumbing: `takeDamage` is already handed the
shooter's origin (or the blast centre) and what delivered it, so `Bot` captures
`deathFrom`/`deathDamage`/`deathKind` there, the authority's `kill` event carries
them to the page (`Game.onNetKill` copies them onto the victim's `NetSoldier`),
and `NetRoster.onDeath` offers the slot's `NetSoldier` to the pool at the
edge its interpolated `alive` falls on — offline as in a match since X2.5c C4,
the page's `Game.botDown` having done it off its own core's `botDown` event
before that (`BABYLON_EXIT.md` X2.5a C4a).

## The throw is TWO throws, and a round is not an explosion

**A round is a BLOW and an explosion is a VELOCITY.** That is the whole of the
split in `RagdollSystem.applyImpulse`, and it is why `CONFIG.bots.death.impulse`
has a second row rather than a multiplier on its first. A rifle round arrives at
a point: the top-level figures are a newton-second on the CHEST, applied `lift`
above its centre of mass so the fold falls out of the geometry, and the eleven
other bones follow because they hang off it — a body dropped where it stood. A
blast arrives on all of a body at once, so `impulse.blast` is a SPEED, spent as
`speed * mass` on every bone at its own origin. Every bone leaves at the same
velocity and nothing is dragged through a joint to catch up.

**Putting a blast's whole throw on the chest instead is a body coming apart, not
a body thrown**, and that is the trap worth naming: 34 kg of torso leaving at 12
m/s with eleven bones on constraints behind it is a corpse with its legs trailing
a metre back. The units differ between the two rows for the same reason and the
config says so — do not read `blast.max` as another 22.

**How far it flies is `deathDamage`, and nothing had to be plumbed to make that
true.** `GrenadeSystem.blastAt` scales its damage by the falloff before
`takeDamage` ever sees it, so what a corpse recorded is already the strength of
the explosion AT THE PLACE THE BODY WAS STANDING. A frag at the feet throws
further than one across the street, a rocket further than the frag and a tank
shell further than either, with no second number to keep in step with `power` —
which stays what it has always been, the SIZE OF THE PICTURE and nothing else.

**`rise` is added to the UNIT direction**, so it means an angle and not a
distance. Without it a charge going off level with a body — on a windowsill, on
a parapet, against the far wall of a room — skids it along the floor, and what a
blast does to a man is take him off it.

Measured on Hollowmere's open ground, a body killed standing with the blast two
metres away at ankle height, horizontal distance travelled before the corpse
freezes:

| what killed it | damage recorded | flew |
| --- | --- | --- |
| rifle round | 34 | 0.12 m (it folds where it stood) |
| a frag's fringe | 30 | 1.6 m |
| a frag at the feet | 130 | 4.2 m |
| a rocket's splash | 220 | 7.2 m |
| a tank shell | 350 / 600 | 8.6 m (both at `blast.max`) |

A grenade that goes off directly UNDERNEATH a body is the one case that reads as
no throw at all, and it is right: the direction is straight up, the body is
lifted about a metre and a half and comes down on the spot it stood on.

**`DamageKind` is the vocabulary and the test is "not a bullet"**, never a list
of the kinds that are explosions — a new one is thrown without this file having
to be told about it. `blast` is the grenade's, `shell` is the tank's gun, its
splash, both anti-tank items and a HULL BREWING UP with somebody inside it
(`docs/vehicles.md`, "four ways out"), and only `bullet` folds.

**The pool holds `RagdollSubject`s and cannot tell the two kinds apart.** That
interface lives in `SoldierModel.ts`, beside the rig it is a fact about (the bone
table is `soldierBones.ts`') — not in `RagdollSystem`, because `DeathCam` needs it
too and a system may not import another one. A `NetSoldier` satisfies it structurally and imports nothing
of the pool's, which keeps it free of any knowledge that a physics engine exists
— and the `Bot` itself is not a subject at all, having no rig and, since X2.5c
C4, no place on the page: `NetRoster.onDeath` hands the pool the slot's
`NetSoldier` at the edge its interpolated `alive` falls on, and `Game` wires
that to `ragdolls.spawn`. The three vectors the pool reads are `Vector3Like`, a
remnant of the offline page offering a `BotRig` caught up to its `src/math`
bot (`BattleView.corpseOf`, until C4). `retire(subject)` is
the one thing the player's corpse needs that a bot's does not: a bot's body outlives
the death cam's window and goes on its own clock, while the player's has to be gone
before the deploy screen comes up over it.

## Glass shards

`DebrisSystem` is the engine's second client and follows every rule above, with
four differences worth stating because each one is the corpse rule NOT applying.

**A shard is a fraction of its PANE, and that is the whole feature.** It threw
twelve 16 cm chips into an 0.8 m cube at the crossing point, whatever it had
just broken — which reads against a small punched window and is absurd against a
shopfront: several square metres of glass vanish in one frame and a handful of
gravel appears where the round went in, so the eye reads the pane as deleted
rather than broken. So `burst` takes the `WorldPane` and cuts the burst from it:
`glass.shards` pieces out of the sheet's own face, laid out ON it, in its plane,
before they are thrown, so at t=0 the burst is very nearly the sheet that was
standing there and the next quarter second is it coming apart. Where a pane is
bigger than a burst the pattern is centred on the hole and clipped to the face
rather than spread thin across it — twelve pieces over ninety square metres is
confetti — and **the right fix for a pane that big is a smaller pane**: see
`kit/city/`, whose shopfronts break a bay at a time, the unit its own piers
divide the elevation into.

**The pieces are CUT, and a cut is not a grid.** They were rectangles first: the
face divided into cells of `sqrt(area / shards)`, a piece filling `shardPack` of
each, twelve of one size square to the frame in rows. Every rule around it was
already the right one and a shatter still read as a mosaic sliding out of a
wall, because a sheet does not fail on a grid — it fails from the point the load
went into it, along RADIALS out of the hole crossed by CONCENTRIC rings, and
what falls out is wedges. `src/systems/glassFracture.ts` is that pattern and
nothing else: `sectors` radials, `rings` concentrics, both jittered, and the
piece between each crossing. Four details carry it — the corners are SHARED so
the pieces tile (draw each its own and the jitter that makes them irregular
opens gaps between them, which at t=0 is a heap rather than a cracked pane);
there is an unbroken HOLE at the impact, which is the part of a real sheet that
leaves as dust; the pattern is CLIPPED to the frame rather than fitted to it, so
a piece may have five corners or eight and a burst near a mullion has a straight
edge down its side; and `shardPack` shrinks each piece about its own centroid,
which is what opens the cracks themselves. Measured on Coldharbour's 4.3 x 2.9 m
bay: twelve pieces of 0.10–1.46 m², four to six corners each, 63% of the pane's
own area, and the pitch they are cut at is still `sqrt(area / shards)` clamped
to `[shardMin, shardMax]`.

**A pattern that hangs off the frame reaches further rather than losing its
budget.** A round through the corner of a bay puts most of a centred disc
outside the glass and the clipped pieces are gone from the burst — eight over a
quarter of the sheet, where a round through the middle throws twelve over two
thirds of it. Cracks do not stop because the sheet is not centred on them, so a
short burst is re-cut with the reach it needed, twice at most. It is also why
`fracture` may hand back fewer pieces than the budget and the caller must ask
how many rather than assume.

**A sheet leaves its frame along its own NORMAL**, and the round drags glass
along its own path only WITHIN the plane. That is not only how a pane fails, it
is what keeps the pieces off the frame and the piers either side of them. Which
side it leaves BY needs no question asked, because every pane that breaks is a
way THROUGH (see `PaneSpec.breakable`): the glass goes the way the round went,
into the room the shot has just opened. It was a question once, when the city's
decorative glazing broke too — a sheet hanging 4 cm off a solid shaft had to
throw its pieces back toward the shooter, the one side provably open, or Havok
spent the first frames shoving bodies out of the concrete they were spawned
inside. That glass no longer breaks, so the case is gone rather than handled.

**The collision box is thicker than the piece it stands for**
(`glass.shardCollide`, 0.09 against a 0.02 m sheet). The floor is a mesh shape
per terrain block and a 2 cm body slips through the seams between them: measured,
one or two pieces of every twelve landed, slid, and then sank through the road
for the rest of the burst. The cost is a piece lying ~3 cm proud of what it
landed on, which nothing about a dark plate on a dark road shows.

**A shard is drawn straight off its body's POSE, with no node at all**
(`BABYLON_EXIT.md` X4.4c; until then onto its own mesh, with no proxy). A
ragdoll needed proxies while its joints were Babylon nodes posed through Euler
channels (they are posed off the pose arrays since X4.1b); a shard is parented
to nothing and posed by nobody, so the quaternion in Havok's pose is the only
thing that ever orients it.

**The outline is in the VERTICES, and the topology is fixed even though the
outline is not.** The mesh was once a unit box with `mesh.scaling` for a size,
which the view made safe — it wrote position and orientation onto an
unparented node and left scaling alone, as the drawing composes a shard at a
scale of 1 now — but a scaling cannot express a
polygon. So every shard is an eight-cornered prism built once (the bound is
exact: a convex quad clipped against four half-planes gains at most one corner
per plane), and a burst rewrites its 48 vertices in arrays the shard already
owns, which our renderer's copy is rewritten from (`PoolDraw.rewrite`, as
`updateVerticesData` wrote the mesh it was until X4.4c). A piece with fewer
corners repeats its last one, which leaves the spare
triangles degenerate — the same trick `GlassFx.collapse` takes a broken pane
off the screen with. Each shard owns its own position and normal arrays rather
than sharing a scratch pair, so each keeps the piece it was cut into. The body is still sized by its SHAPE, cached by
rounded extents, and the step is 0.1 m: a cut makes every piece a different size
where the grid made twelve of one, so the rounding is coarse on purpose against
a cache that would otherwise grow all round.

**The distance gate is its own number, not the fog wall — and it is an apparent
size.** The two systems that share `EnvironmentSpec.fogEnd` are asking "can
anything be seen at all", and on Coldharbour that is 480 m. A 16 cm chip is a
pixel at sixty metres and a 1 m panel is not, so `CONFIG.glass.shardDistance`
(150) is quoted for a piece of `shardMax` and everything smaller gates nearer in
proportion — 0.35 m pieces stop at ~44 m. **The BREAK is not gated
by it**: the pane goes at any range, because that is the world changing rather
than an effect playing.

**The pool EVICTS, but only what has already landed.** It refused outright
first, on `GrenadeSystem`'s rule — but a refused burst is a window that came out
of a building with no glass in it, which is the mismatch this system exists to
stop. `glass.shardSteal` (1.6 s) is the compromise: a burst still in the air is
never stolen, because glass that vanishes mid-fall is worse than glass that never
flew, while one lying on the pavement is fair game.

The budget is one budget with the corpses'. `glass.shards` (12) times
`glass.maxConcurrent` (4) is 48 bodies, four corpses' worth — against eight
corpses (96 bodies today; the reading was taken on the six-bone body) measured
at 0.121 ms/frame with the whole roster's AI at 0.39–0.42 ms in the same run.
Raise either and raise the other knowingly.

**The pool is one phase, and it used to be two.** The meshes were built in the
constructor and `attachBodies` hung rigid bodies on them from a `physicsStarted`
callback, so a window broken before the WASM landed still threw shards on a
scripted ballistic arc with the terrain as a floor. The engine is up before this
system is constructed now, so `buildPool` makes the shard and its body together
and a shard has never existed without one. It is still not built on the frame a
window breaks: 48 shards' arrays, our renderer's copy of them and their shapes
are not a cost to pay on the frame somebody pulled a trigger, which is
`DeathCam`'s reason for building its stand-in rig at `startRound`. What a burst
DOES pay for on that frame is a `cut` per piece — a rewrite of vertices the
shard already has, and never a geometry, an index buffer or, once a size has
been seen, a shape.

## The death cam

`Game` goes `playing -> dying` before the deploy map: a body is stood up where the
player fell, thrown by the round that did it, and the camera leaves the head to
watch it land (`src/systems/DeathCam.ts`, `CONFIG.player.deathCam`).

**It is a step in the state machine, not a lid, and that is the whole feature.**
`updateWorld` — objectives, bots, rounds in the air, bodies on the ground — runs in
full underneath it, so the tickets bleed, a squad takes the flag you died on, and
your killer walks past while you watch. A death cam over a frozen world is a
screenshot. `updateWorld` was split out of `updateGameplay` for exactly this: the
cam needs every line of it and not one line of what surrounds it.

**It costs no time.** `enterDeploy` is opened with `respawnDelay` MINUS the time
already spent, so a life is still eight seconds end to end. Lengthening `time`
without that subtract turns feedback into a punishment.

- **The body is the BOT rig**, which is why the retired GLB player body could be
  deleted outright: it hands to the pool with nothing adapted and is already what
  `RAGDOLL_BONES` is measured against. It is built at `startRound`, not at the moment
  of death — a joint tree (and, for the first rig of a side, that side's kit) is not
  a cost to pay on the frame the player is killed on. It is drawn as every body is,
  an instance of its side's kit by our renderer (`BABYLON_EXIT.md` X4.1d), and it
  is no longer stood up under the building card: the body pipelines are asked ahead.
- **It is the second rig in the game and it is filed with the CULL like the
  roster's.** `buildSoldier` has two callers — `NetSoldier` and this (the offline
  `BotRig` was a third until X2.5c C5) — and this one is not in the roster, so
  `Game.installBodyPools` has to name it
  explicitly (`DeathCam.body`). It was left out for a long time, and what that
  cost was the player's own corpse ragdolling with its head missing: nothing had
  ever drawn the rig, so `WorldCulling`'s size gate measured every part of it from
  the world ORIGIN rather than from the camera four metres away, dropped the small
  parts, and by dropping them made sure their world matrices were never computed
  either. `docs/rendering.md` has the measurement and the general rule under it.
  **A fourth rig would owe the same line** — and since X4.1d the filing is also
  what DRAWS a body (`Game.drawBodies` draws the filed rigs and no others), so a
  rig left out is not drawn at all.
- **It is a stand-in, not the player.** `Player` has no rig and never grows one: it
  is a sweep ellipsoid, a viewmodel and an eye, and owns no mesh at all. The corpse is
  a separate object stood up at `Player.floorY` under `Player.position` (the FEET, not
  the sweep body's centre half a body up) and hidden again at the end, so nothing in movement, collision or hit detection ever
  gains a mesh to disagree with.
- **It is stood up in the STANCE they died in**, off `Player.stance` — the eased
  blend, not the `crouching` intent, which would round a body a third of the way into
  a crouch up to a full one and spend half a metre of pop on the one body the camera
  is about to point at for four seconds. Two things follow the blend and they are not
  the same thing: the rig is posed by `animateSoldier`, which drops the hips and leaves
  the boots planted, and `RagdollSubject.center` comes down to `crouchCenterHeight`
  because that is where the round landed and what the throw is aimed away from. The
  ROOT does not move — the crouch lives inside the rig, so a root pulled down with it
  puts the feet through the floor. It is the same split `SimPlayer` draws for a remote
  body.
- **The camera leaves the head through `CameraSystem.place`, the one exception to
  that system's own invariant**, and `update` is simply not called in that window — so
  no look input, ADS blend, recoil, bob or landing spring advances, and the aim is
  exactly where it was left when the round comes back. `place` writes the roll and the
  FOV explicitly, or a camera handed over mid-landing would watch the body through a
  tilted, zoomed frame for four seconds.
- **The pull-in is the only occlusion pick in the game outside combat**, and it is
  cast from the BODY outward, never from the camera in — a ray the other way starts
  inside whatever the camera has already backed into and reports the far face of it,
  walking the camera further into the stone. Its origin is the body's own chest rather
  than the look point, which during the rise can be inside a wall the player died
  facing. Measured against the valley rim: the camera stops 0.22–0.27 m short of the
  collider face and never crosses it. It was affordable because
  `Player.probeGround` is not running while the player is dead; now that the
  probe is analytic it is affordable outright, and it is the only whole-scene
  pick left in the death cam.
- **The frame is anchored on the corpse's own chest joint**, smoothed at
  `followRate`, which makes one set of numbers work at both ends of the fall: a
  standing body puts the chest at ~1.1 m and a fallen one at ~0.3 m. The joint is read
  composed FRESH (`SoldierModel.jointPosition`) — while the ragdoll owns it, it is
  posed off the chest body's own pose, as the step last left it.
- **This body is never refused, and it needs no exception to say so.** It is at the
  camera, so the distance gate — the pool's one remaining refusal — cannot reach it,
  and a full pool evicts its oldest corpse, which for the whole four seconds is never
  this one. The cam used to carry a `priority` flag for that half and a copy of `Bot`'s
  collapse tween for the other; both are gone, and with them the difference the tween
  had here (no hide at `hideTime`, because a body that vanishes two thirds of a second
  into a four-second shot of it is what this state exists to remove).
- **The pointer lock is deliberately KEPT.** There is nothing to click, and dropping
  it would trip the lock-loss pause on the very frame the shot begins. `enterDeploy`
  releases it one state later — and it is also the single funnel for retiring the body,
  so every path out (the clock, the round ending) hands the rig back. The map viewer's `F2` is not a path out: it is a lid that HOLDS the page's
  own match, the cam with it, and lowering it puts `dying` back where it was.

`HUD.setDeathCam` raises `.dying`, which hides the same four things `.paused` does
and is a class of its own anyway: a pause hides them because the world stopped; this
hides them because the world did *not* and the player is no longer in it. The gauges
stay for the mirror-image reason — they are live and true, and watching the tickets
run while you wait is half of why the cam is worth showing.
