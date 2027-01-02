# Bots: navigation, scaling, perception and squads

The nav graph and its silent caps, the three things carrying the frame budget,
what a bot notices without a ray, what a squad tells itself, and how squads
choose. Split out of [`CLAUDE.md`](../CLAUDE.md), which keeps the summary; this
file is the contract for `NavGrid`, `ObstacleField`, `CoverMap`, `SquadRadio`,
`Bot` and `BattleSystem`.

## Navigation

`NavGrid` is built from the finished collider set at map load. The graph node is a
**surface** — a (cell, height) pair — not a cell, because one cell can hold the creek
floor and the bridge deck above it, or the barn floor and its hayloft.
The cap is `CONFIG.nav.maxSurfaces` (3) unless the map raises it
(`MapLayout.surfaces`) — Coldharbour, whose buildings have three walked floors
in them, states 4.

**The cap fails SILENTLY, and anything stacked has to be built
around it whatever the number is.** `addSurface` returns when the list is full,
so the next candidate in
a cell is discarded with nothing thrown and nothing to see. Terrain always takes one
slot, which leaves two at the default.

**The discard is in ARRIVAL order, not by height, and that is the lever.**
`addSurface` inserts sorted but refuses once the count is reached, so which
surfaces a crowded cell keeps is decided by the order the BUILDER pushed its
colliders — which makes emission order part of a builder's design rather than an
implementation detail. The rule is: **walked surfaces first, cover and parapets
next, roofs last.** `kit/buildings/manor.ts` states it for one building ("Roofs are emitted
LAST"); `kit/city/` generalises it, because a three-storey office stacks a
ground floor, two slabs, two window spandrels, three wall heads and a roof into
one perimeter column — nine candidates for four slots. Measured on Coldharbour
with a route probe from both home spawns: with that order, even the default 3
keeps every walked storey reachable, and it is the spandrels and the roof that
fall off the end. Get the order wrong instead and a floor leaves the graph with
the slab still drawn, the stair still climbable and nothing in the console. A stepped structure built the obvious way — nested solid
colliders, one per tier — spends a slot per tier in the cells at its centre and
therefore loses its TOP tier, the one thing anyone climbs it for. The fix is that
**each tier's collider is only the RING of tread it actually exposes**, so a cell
centre falls inside exactly one: `topFaceHeight` returns null outside a box's own
XZ footprint and `rasterize` skips on null. The visuals stay nested solid boxes,
which is also what satisfies the thick-box rule. `buildTempleRuin` in
`kit/structures/templeRuin.ts` is the worked example and carries the per-cell budget as a
table; `buildStiltHut` is the other end of it, sitting at exactly three (terrain,
platform, roof block) and forbidding a second floor slab in its header.

Every cell's *base* surface comes from `TerrainField.heightAt` at the cell centre.
Heights above the base come from evaluating each collider's top-face *plane* at the
cell centre, not from its bounding box: a pitched ramp's AABB reports its peak
across the whole footprint and would read as a wall. If you touch `topFaceHeight`,
note the half-thickness is `h/2/cos(rotX)` and the slope is `tan(rotX)` — writing it
as `h/2*cos` and `-tan` is the easy sign error, and it silently makes every ramp
unwalkable.

**A surface id is a COMPACTED index, and every array is allocated over the
surfaces that actually EXIST.** `cellBase[cell]` is a cell's first id and its
surfaces run to `cellBase[cell] + counts[cell] - 1`; `surfaceCell` is the way
back, and both are on `debugSnapshot`. It used to be `cell * maxSurfaces +
slot`, which reserved every slot in every cell whether anything stood there or
not — measured occupancy is **1.58 surfaces per cell on Coldharbour, 1.02 on
Harrowmead and 1.47 on the proving ground** — so the graph, the seven flow
fields and the cover bake were all paying 2.3x to 2.6x over for padding that
every read already walked `counts` to skip. Nothing outside `NavGrid`,
`CoverMap` and the viewer (the map editor before it) has ever held a surface id,
and all three must index
through `cellBase`: `CoverMap` borrows the graph's own array rather than
re-deriving the arithmetic, because a second copy of it can drift and address
the wrong spots with nothing to see.

The rasteriser still fills a `cells * maxSurfaces` **scratch** — a sorted insert
cannot know its own length before it has run — and that scratch is `.fill(-1)`
to pad the slots no surface takes. It is thrown away in the constructor, and the
-1 is **not** a "below ground" sentinel: every read walks `counts[cell]`, which
is what lets sunken terrain hold ordinary negative heights. Any new consumer must
bound on `counts` rather than testing `y < 0` — and the one place that was
testing it, the editor's island finder (`viewer/validate.ts` now), was reading
the padding rather than the ground and is now bounded properly.

Reachability is a flood fill from the map's outer ring. That is what keeps bots off
rooftops: a roof is a perfectly good standable surface, but nothing beside it is
within a step. It also assumes that ring is open ground, which is why a terrain
patch putting a *wall* edge out at the ridge is flagged.

**A link is cut when the segment between two cell centres crosses a solid box**
(`severLinks`). Sampling one column per cell centre means a wall thinner than a cell
— every fence, dry-stone field wall, ruin wall and gravestone — can sit *between*
centres, leaving the cells either side both standable and linked; the flow field then
points straight through the wall and the bot walks into it for the rest of the round
(`ObstacleField` keeps the body out of the stone but cannot change where the field
says to go). Testing the segment rather than blocking whole cells is what keeps the
1.6 m cottage doorways passable. A box only counts as a barrier where it stands more
than `stepHeight` above both ends of the link, so decks, kerbs and the terrace's top
face don't cut the links leading onto them.

**That barrier test is evaluated from the top-face PLANE at the crossing, which is
what lets a PITCHED box through the same gate as an upright one** — and it must,
because "pitched" does not mean "ramp". A ramp spares itself: its slab at the
crossing is within a step of the surfaces at either end of a link running up it,
exactly as the terrace's top face is, and its underside spares the ground beneath
it by `HEADROOM`. A stair's *parapet* is pitched too, only because it rails a
pitched flight, and it stands a metre over the treads — so it severs, as it should.
`severLinks` used to skip every `rotX !== 0` box outright on the reasoning that
ramps are surfaces rather than barriers, and the manor's grand stair is what that
cost: the parapet severed nothing, so the graph offered diagonal links straight
*through* the handrail, every flow field preferred that shortcut to the flight's own
foot, and `ObstacleField` — which reads the same box correctly — pushed each bot
back out. Measured on Greyfen, a bot climbing from the great hall took **9.7 s with
four watchdog detours and ~3 s of grinding against the rail, against 4.6 s and none
once the link is cut**; the stuck watchdog is the only reason it was slow rather
than stranded. Severing them changes no connectivity anywhere — walkable surface
count and all seven flow fields' reach are identical on both maps — because a rail
only ever cut the shortcut, never the route. `segmentHitsBox` answers for pitched
boxes for the same reason: a footprint test says where a box *is*, and whether it is
a barrier belongs to the caller. `CoverMap` still skips them, for a reason of its
own that its comment carries.

**A surface keeps ONE link per direction — the nearest STANDABLE neighbour — and
that is why `clearBlocked` runs before `link`.** A surface with no headroom can
never be stood on, so letting one win the single slot spends the link on a dead end.
It is not a rounding error: it made every ramp on the map a coin toss. The ground
*under* a ramp is blocked while the slab is within `HEADROOM` of it, while the
ramp's own top face is a separate surface only once it stands more than `HEIGHT_EPS`
(0.35 m) above that ground — below which `addSurface` merges the two and the climb
is free. Between 0.35 m and the `stepHeight` at which the buried ground drops out of
range there is a band where both are candidates and the blocked one is nearer, and
whether a ramp's cell centres land in that band is decided by the placement's world
position. The barn's loft ramp landed in it and the hayloft was unreachable by every
bot on the map.

**A ramp must also run on PAST the ground rather than stopping level with its own
structure's floor.** Nothing guarantees a placement's `y` is zero or the floor under
it level, and a foot even a couple of centimetres over `stepHeight` above the
terrain severs everything above it — Hollowmere's second barn carries `y: 0.33` and
did exactly that. A `stepHeight` of overrun buries the last stretch instead, where
the terrain simply wins the surface and it costs nothing. `buildBarn`'s `rampDrop`
is the worked example.

One flow field per objective (5 flags + 2 home spawns) is precomputed at load; the
map is static so nothing is ever recomputed. Bots read `nav.steer()` and never run
their own pathfinding. **A field is a `Uint16Array` of BFS STEP COUNTS over the
graph's surface ids, never a distance and never a float** — `FLOW_UNREACHED` is
the top of the type and stands for ground the goal cannot reach, so it loses
every `<` a steer makes exactly as `Infinity` used to. Seven of them over a
1500 m map is the reason the width is a rule rather than a detail
(`ENGINE_UPGRADE.md` S4); anything that wants a real cost or a real distance per
surface belongs in an array beside this one. **Bots do not sweep** (`CollisionField`) — a cell being
walkable *is* the collision test, and it already accounts for headroom and step
height; 16 agents sweeping every frame is not affordable (it was 16 agents
walking the collidable mesh list when the sweep was still Babylon's).

**The grid is too coarse to be the whole collision test, though.** One column per
cell *centre* means a collider narrower than 1.5 m — every scattered tree (1.1 m),
gravestone, fire drum — can sit between centres and leave every cell around it
walkable. `ObstacleField` is the sub-cell half: collider boxes bucketed at load,
queried per step to push a body clear of anything it overlaps. `Bot.stepTo` consults
it, then asks the grid; `Bot.tryMove` retries each axis alone so a blocked step
slides instead of freezing. Two rules keep the push-out from causing the problem it
fixes: it is a *preference*, never a veto (if the pushed-clear spot is somewhere the
graph rejects, the bot takes the overlapping one — frozen is worse than clipping),
and two fruitless sidesteps in a row set `squeezeT`, which drops the push-out for a
second so a bot wedged in a gap narrower than its own body gets out.

**The graph picks the SURFACE and the geometry places the FEET, and that split is
the same coarseness read on the other axis.** A surface is one column sampled at a
cell CENTRE, so `NavGrid.heightOf` is flat across the whole 1.5 m cell — which is
right for the questions the graph is asked (which storey is this, is that step
legal) and wrong for standing a body on a hillside. `Bot.settle` used to write that
tread straight into `position.y`, so a bot climbing a slope held its height across a
cell and then took the cell's whole rise in one frame: half a metre at 20 degrees, a
stair flight up a hill nobody had built stairs on. It also put the hit sphere, the
eye and the LOS target at the same wrong height, because everything about a bot's
body hangs off that one point.

The fix is that `settle` still asks the graph which surface the bot is on and still
holds the graph's own step rule, and then asks `BattleCtx.groundHeight` where that
surface actually is at the exact point — the drawn floor (`TerrainField.surfaceAt`,
not the smooth field it is cut from) and the collider boxes, highest wins. It is
`clearObstacles`' sibling in every respect: the same two structures, the same
bucket walk, no ray, and the same geometry `Player.probeGround` has always read —
which is what puts a bot's feet and a player's on one floor rather than on two
descriptions of it. **It is banded to `stepHeight` either side of the graph's
answer**, and that band is what keeps it a refinement rather than a second opinion:
a bot on a bridge must not be handed the creek under it, and one beside a stack of
crates must not be handed their top face. Nothing in the band means nothing better
was found and the graph's height stands, which is the old behaviour exactly.

**The step test is then taken between two precise heights, and that half is not
merely tidier.** Comparing a refined `position.y` at the low edge of a cell against
the CENTRE height of the cell uphill charges a step with most of a cell's rise that
the body is not taking, which on anything steep refuses moves the graph itself
allows. Measured over twelve seconds of a live round, counting frames that moved a
bot more than 10 cm vertically while covering under 5 cm of ground: **Harrowmead 258
such frames against 0, worst single frame 0.54 m against 0.03 m; Sarab 253 against
0, worst 0.24 m against 0.011 m**, with the total climb over the run unchanged
(105.8 m against 108.9 m on Harrowmead) — the bots walk the same hills, they just
arrive up them continuously. Flat maps have nothing to gain and lose nothing:
Cinderhaven's quays and Greyfen's valley floor read within a few centimetres either
way. A crewed bot is outside all of this, its position being the hull's.

This is why bots stuck in props were also unshootable: `CombatSystem.fire` caps a
shot at the first `solid` hit and only counts a target sphere closer than that, so
the prop ate every round aimed at the body inside it. The two symptoms are one bug.

## Bot scaling

Three things carry the frame budget; undoing any costs ~10× draw calls or a
permanent hitch:

- **The rig pool is built once per ROSTER SIZE and never disposed inside a
  round.** Death takes a body out of the world — `Bot.shown` in the core, and
  on the wire the `dead` progress a client's `NetSoldier` hides its rig at —
  and respawn puts it back; a rig the ragdoll pool held is handed back in its
  rest pose (`RagdollSystem.release`, `resetSoldierPose`). A rig is a joint
  tree and a slot in the frame's instances (its DRAWING is its side's kit,
  built once, `BABYLON_EXIT.md` X4.1d), and Conquest respawns continuously.
  **The pool
  is two halves since BABYLON_EXIT.md X2.2 C7**: `BattleSystem` holds the
  `Bot`s — simulation on `src/math`, no rig, no scene, no camera — and a
  client's `NetRoster` holds one `NetSoldier` per slot the round fields, drawn
  off the snapshots and writing nothing back. **Since X2.5c C4 that is the
  only rig a bot has, offline included**, the page being a client of its own
  match; until then the offline page held a `BattleView` of `BotRig`s that
  followed the core's bots directly. The authority builds no rig at all (its
  peak RSS on Sarab fell from 471 MB to 426).
- **A body near enough to be looked at is a skinned FIGURE** on the same rig
  (`entities/soldierFigure.ts`, `docs/rendering.md` "The figure: a soldier up
  close"); what follows is the far body, which is all of a roster but the few in
  front of the camera.
- **Every body of a side is an INSTANCE of one kit** (`SoldierModel.soldierKits`,
  drawn by `render/BodyDraw.ts` since `BABYLON_EXIT.md` X4.1d) — forty-odd
  boxes and faceted lofts merged one SEGMENT per joint, fifteen with the
  visor, built ONCE a side and never a Babylon mesh. **What a body costs is
  therefore VERTICES and a joint compose, and no longer draws**: a frame draws
  the whole roster a RANK at a time (each body's `r`th segment nearest the
  eye, the order Babylon's queue drew a rig's meshes in), at most twice the
  segments a body has however many bodies, where a rig was fourteen meshes
  and fourteen draws apiece (672 on Sarab's 48). `KIT_PALETTE` moved the
  albedo into `uv2.x` and every matte part wears one material, so a pouch, a
  kneepad, an antenna and the helmet band are all free; a matte colour
  missing from `KIT_PALETTE` is REFUSED at the build, and an EMISSIVE cannot
  join the palette any more than gloss can join `MapBuilder`'s — the visor is
  a segment of its own, drawn by the emissive palette's program. The two
  forearms are the one split paint cannot fix, paid for by the ELBOW, which
  is what puts both hands on the rifle.
- **AI is staggered at `CONFIG.bots.thinkRate`**, round-robin across frames.
  `acquire()` gathers candidates by distance and ray-tests them in ascending order,
  returning the first visible one — testing all of them fires up to 30 picks per think.
  Two things keep that honest: the view cone rejects most candidates *before* any ray,
  and `CONFIG.bots.acquireRayBudget` caps how many survivors get tested. A dead bot
  must also not consume a think slot, or the living half of a roster thinks at half
  the advertised rate.

**How big the roster IS is the map's, on both sides**, and on a CLIENT the pool
is exactly that roster rather than a ceiling every map pays for.
`MapLayout.perTeam` defaults to `CONFIG.bots.perTeam` (8) and is bounded by
`CONFIG.bots.maxPerTeam` (24); Sarab and Cinderhaven are the two maps that
state one (24 each), and `perTeamOf` is where the default and the bound live.
The page's own match asks the core for exactly that pool (`RoundSpec.pool`,
`SimCore.startRound`), which reaches `BattleSystem.setRoster` — a no-op at the
same size and otherwise a new pool — and `Game.buildRound` hands the same
number to `NetRoster.setFielded` (through `NetSession.setFielded`), which
rebuilds the rigs when the count or the viewer's side moved since the
session's own pool was built. **That is two different lifetimes on the two
kinds of match.** A server's session outlives every rotation, so its pool is
rebuilt only when the count or the side moves. The page's own match is a FRESH
session every round — `Game.openLocalRound` calls `leaveMatch`, which disposes
the last `NetSession` and its `NetRoster`, and builds a new one whose
constructor builds a pool of the map's own `perTeam` a side (the session is
handed it, `perTeamOf(mapDef.layout)`) — so every offline round, a same-map
restart included, builds its rigs anew, ONCE, and `buildRound`'s `setFielded`
finds nothing to do unless the viewer's side moved. (Until the constructor was
handed the roster it built the shipped eight, and the two 24-a-side maps
built their rigs twice a round.) That is a known cost, paid under the loading
card; "built once and never disposed" still holds INSIDE a round, which is the
frame budget's claim — so a map that says nothing
gets the same sixteen bodies with the same squads, the same launchers, the same
molotov carriers (each squad's LAST body, the launcher's rule from the other end
— `docs/grenades.md`) and the same movement seeds it always had, bit for bit.

**Rebuilding is the one place the rule above bends, and it bends because the
alternative is a per-frame tax on the maps that did not ask for anything.** A
pool built to `maxPerTeam` would leave thirty-two bodies nobody is fighting in
the frame's own active-mesh walk on every 8v8 map — `WorldCulling`'s whole
argument is that a DISABLED mesh is skipped cheaply and not skipped, six hundred
meshes at ~0.67 µs on a village whose entire frame is under 2 ms. So the bend is
placed where a round's build already holds a loading card over the wait — on a
server's session only when the map changes what it fields, on the page's own
match at every round, the session being new (above). Both halves sit at a
ROUND's start and neither
in `installMap`, which is about the MAP (the map editor, its other caller until
X5.3c, had no round, no player and no bots). On the page `NetRoster.setFielded` is called from
`buildRound` after `RagdollSystem.reset`, the ragdolls being what holds a RIG;
in the core `setRoster` is `startRound`'s first line, before `setDifficulty`,
which draws a skill for every bot in the pool it is handed, and `setRoster`
clears what holds a BOT (the bench, the crews, the unfielded) itself.

**Nothing else in this layer knows a size.** The squads come out of
`squadSize` (24 a side is six squads rather than two, and `planSquads` has never
counted them), `SquadRadio`'s per-squad boards grow on demand, the squad-order
and centroid arrays are grown in `updateSquads`, the think budget is
`inPlay * thinkRate * dt`, and `assignSkills` is handed the pool. The one
paragraph in `BattleSystem` written against a NUMBER is the note declining a
spatial hash, and 24 a side is ~2,400 pairwise compares a frame — still inside
the ~64-body roster that note names as the point to revisit it.

**On the AUTHORITY `setRoster` is called exactly once and the pool IS the
ceiling**, which is the mirror image of everything above and is the right trade
there for the opposite reason: that process draws nothing, builds no rig and
walks no meshes,
and it needs team 1's block to begin at the same slot index on every map a match
rotates onto, because a slot index IS a bot index and a table that grew and
shrank under the humans sitting in it would take `ScoreBook`'s rows, the wire's
identities and the bench with it. `SimCore`'s constructor sizes the pool to
`CONFIG.bots.maxPerTeam` and `startRound` calls **`BattleSystem.setFielded`**
with the map's own `perTeamOf` — so a match on Sarab or Cinderhaven is 24v24
and a match anywhere else is 8v8 out of the same pool.

`setFielded` is the third member of `aside`, and a body it sets aside is set
aside exactly as a benched one is: dead, off the field, no ticket, no target, no
squad, nothing torn down. It is a separate set from `benched` because the two
are cleared by different things — a human leaving un-benches one slot, a
rotation re-decides all of them — and because `SimCore.startRound` re-benches its
seated humans over the top of whatever a rotation just decided. It is EMPTY offline, where the pool
is already the map's and the page's own match fields all of it. The one thing that had to follow it is the think budget:
the pass skips an aside bot without spending on it, so a budget taken from a
pool three times the size of the fight would have given the bodies that ARE
fighting three times their advertised reaction speed.

`server/simulate.ts` used to ask for the map's roster itself, because the
authority would not. It no longer asks at all.

Bots hold a target until it dies, breaks LOS, or leaves range. Without that
hysteresis, "nearest visible enemy" flips every tick in a crowd, which resets `aimT`
so bots essentially never finish their reaction wind-up and fire — this looked
exactly like "bots don't shoot". It is also why losing a target does not simply null
it: `BotMemory.lastAimed` outlives `target`, and re-acquiring the same enemy resumes
at `profile.reacquireDelay` instead of from zero.

## Bot perception, cover and skill

**Everything a bot notices without seeing it is ray-free by construction** — the LOS
budget is the one thing here that does not scale.

- **Field of view.** `acquire()` gates on a cone around `Bot.facing` before it
  ray-tests (bots used to see 360° instantly out to 55 m). Two exemptions:
  `peripheralRange`, and a widened cone while a threat cue is live. It gates
  *acquisition* only — a bot faces its target once it has one, so you can flank an
  unaware bot, never a fighting one.
- **Damage direction is free** — `CombatSystem.fire` has always passed the shooter's
  origin into `takeDamage`. **A BURN is the one exception**: its origin is the
  middle of a molotov's fire, which is not a shooter, so `takeDamage` does not
  file it in `BotMemory` (that turned bots to face the flames and hold their
  ground in them) and starts `burnT` instead — a run straight away from the fire
  that overrides whatever the state wanted. See `docs/grenades.md`.
- **Hearing** is a squared-distance sweep inside `BattleSystem.botFire`, with a
  jittered position so bots converge on the *sound*, not the shooter. The core
  calls `hearGunshot` for a person's own fire (`SimCore`, at the shot and the
  hull's gun alike).
- **The rifle is SHOULDERED, and that is the simulation's** (`soldierPose.ts`):
  `GUN_AT` puts the butt in the right shoulder of a chest BLADED 0.36 rad off the
  feet (`BLADE`), which the rifle and the head take back, so the bore holds the
  look and both hands reach. Standing still a body has a STANCE and crouched still
  it is down on one KNEE (`kneel`, at the squat's own hip height, so the helmet is
  where the hit sphere is); moving, both go back to the legs the gait can step
  ("Boots on the ground", below).
- **A bot's MUZZLE is an outcome, so it is ARITHMETIC and never a rig read.**
  It is where a bot's shot is heard from and where its rocket leaves, and
  `Bot.muzzleWorld` replays it (`soldierPose.ts`'s `soldierMuzzleToRef`) off
  the root `syncTransform` last stood (`Bot.rx`..`ryaw`) and the pose last
  solved — the same float32 node chain Babylon's forced
  `computeWorldMatrix(true)` walked, bit for bit (BABYLON_EXIT.md X2.2 C5
  proved it against the rig at every read over whole rounds on all seven
  maps). **The pose is FILLED every frame for every live bot and SOLVED only
  when something reads it** (`Bot.solved` — the same numbers whenever, since
  `SoldierMotion.fill` is the stateful half), because the muzzle used to be
  the frozen rig's: the authority, whose "camera" is the origin, answered with
  a live pose only for bots within 35 m of the map's centre, and offline the
  camera decided (X2.2 C6, a named fight-hash change). No rig reads a `Bot`
  any more — X2.5c C5 deleted the offline `BotRig` with its pose-freeze LOD
  (`lodFreezeDistance`), and a client poses its `NetSoldier` off the wire. The
  round's own ray is `eyePos` and does not move with it.
- **A shot is heard differently by the two sides, and the difference is WHERE
  the cue lands.** To the side being shot at, the noise IS the shooter: the cue
  is the muzzle, which is the thing worth looking at. To the shooter's own side
  it is a report saying which way the fight is, so the cue is placed
  `friendlyCueLead` (20 m) down the line the round actually flew — which is why
  `hearGunshot` takes a direction, and why every caller passes the one it fired.
  `friendlyHearMult` had always *said* a friendly shot means "the fight is over
  there"; the muzzle position was not that sentence. A cue is read in exactly
  two places — the facing (`Bot.update`) and the hunt destination (`hasCue`) —
  so one landing on a friend turned every squadmate in earshot round to stare at
  the man firing and then walked them over to where he had been standing. The
  lead is FLATTENED into the ground plane, because both readers take a cue's
  x/z and a lead spent on a steep shot would put it in the air or under the
  floor; a shot with no ground bearing at all leads nowhere and stays at the
  muzzle. And it is normalised where it is spent rather than trusted, because
  one caller is `SimCore.resolveShot`, where the direction came off the
  wire and `server/wire.ts` proves only that it is three finite numbers.
- **A friendly shot inside `friendlyHearMin` (12 m) is not a cue at all.** A bot
  standing next to the man firing learns nothing from the noise — it can see him
  and it can see which way he is pointed — and it is the listener the lead above
  serves worst, since at that range a large swing of the head buys a very small
  change of bearing. It is the FRIENDLY floor only: an enemy firing from three
  metres is exactly the thing to react to. Hearing is for what you cannot see.
- **Near misses** ride the target loop `CombatSystem.fire` already runs: one extra
  sphere test at `hitRadius + suppressRadius`, reported via `onNearMiss`. It carries
  the round's point of closest approach as well, which is the same event the
  player's suppression and their directional crack are built on — the player is
  suppressed by exactly the thing that suppresses everyone else.
- **Lost line of sight costs no ray either** — `fire()` already pays for a wall pick,
  and a run of `losBrokenShots` blocked rounds drops the target.

**A bot's round falls off with range, and bots have no head zone.** Both are
deliberate and they pull in opposite directions, so read them together.

Bots carry no weapon from `CONFIG.weapons` — they fire one flat round — so
`bots.damageFar`/`falloffNear`/`falloffFar` are the whole of their damage curve.
It is fitted to the band they actually shoot in rather than to `range`: they
will not open fire past `engageRange` (55) and back off inside `minEngageRange`
(6), so a ramp ending at 70 would spend most of itself where nothing is ever
fired. 25 falling to 17 over 18 → 50 m makes them a four-shot kill inside 18 m,
five to 38, and six beyond. **This is a real difficulty reduction and the main
thing to feel-test**; it is also the point, since sixteen bots hitting for 25 at
any distance mean a crossed square is a coin toss no movement can improve.
`bots.damageFar: 25` restores the old behaviour exactly.

The head zone runs the other way, and its absence here is load-bearing rather
than an omission — see [`weapons.md`](weapons.md). Bots aim at `t.eyePos`, the
very point the zone is centred on, so a head sphere their rounds could reach
would make every accurate bot shot a headshot. Because the gate is
`ShotOptions.headMult` and they pass none, the sphere is never even ray-tested
on their path: sixteen shooters pay nothing for a feature they do not have.

**Cover is baked, never probed** (`world/CoverMap.ts`): one bit per direction per
surface, 16 directions, three masks — the same reasoning that makes `NavGrid` bake
seven flow fields. A cover query costs a bit test, and because the masks NEST it
answers with a `CoverKind` (`hard` / `crouch` / `none`) rather than a boolean.

- **Hard cover is 1.7 m — the hit sphere's top, not the 1.55 m eye height.** LOS is
  tested from the eyes but hits are tested against the sphere (`center.y + hitRadius`
  = 1.65). Bake at eye height and a bot behind a 1.6 m wall is *visible but
  unhittable*, which reads as broken netcode.
- **Crouch cover is 1.3 m, and it is 1.15 plus a measured margin.** 1.15 is the
  same derivation one stance down — `player.crouchCenterHeight` (0.4) plus
  `hitRadius` — and on its own it is a lie. A shooter's eye stands at 1.55,
  *above* a waist-high wall, so the round comes DOWN over it and can still find
  a ducked body behind it; hard cover escapes this because the wall stands over
  the shooter's eye as well, and no line between two points below it clears it.
  Ray-tested against real geometry with the game's own round question,
  a 1.15 m bake left the crouched sphere exposed on **20% of Hollowmere's
  crouch-only bearings and 48% of Coldharbour's**; at 1.3 m with the short probe
  below, **182 of 182 sampled bearings on Hollowmere block the crouched sphere
  and 135 of them leave the standing one exposed** — which is the whole claim
  the stance makes, measured.
- **Crouch cover is CLOSE cover** (`cover.crouchProbe`, 2 m, against
  `probeDistance`'s 4.5 for the other two). The margin above is proportional to
  how far the wall stands from the body — a low wall you are pressed against
  covers you and the same wall four metres back is one the round clears on the
  way in. Stretching the probe to 4.5 would need 1.45 m of wall to stay honest
  at `minEngageRange`, which is most of the way to hard cover and would leave
  the mask nearly empty. It also matches what a bot does with the spot: it hugs
  it and peeks UP, rather than stepping out.
- **Soft cover (0.9 m) is a steering preference and nothing else**, and it is now
  the only one of the three that is: it biases movement toward walls and away
  from open ground, and a bot behind something between 0.9 and 1.3 is exactly as
  shootable as one in the open however low it gets. Never treat it as protection.
- **The three nest by construction** — 1.7 > 1.3 > 0.9, and the bake sets the
  shorter masks whenever it sets a taller one. That is what lets `kindAt` be two
  bit tests, and it is why `hard` never has to be checked as "hard but not
  crouch".
- What it buys, measured on Hollowmere: 23,817 walkable surfaces × 16 bearings,
  of which 35,310 pairs are hard cover and **4,516 more are crouch-only** — a
  ~13% increase in the ground that offers a bot real protection, and a `findCover`
  that answers `crouch` on ~8% of searches. Greyfen has almost none (its trees
  are hard cover and its ferns are nothing); the band is thin on purpose, because
  everything in it had to earn the 1.3 m line.

**The stance itself is `Bot.crouchBlend`, and every consequence rides the BLEND
rather than the decision.** `wantCrouch` is re-decided from scratch every frame —
standing is what a state gets by saying nothing — and the ease is
`player.crouchBlendSpeed`, the player's own number, because it is how fast a body
folds rather than a property of whoever asked. Off the blend come the eye, the hit
sphere, the pose, the speed (`cover.crouchMoveMult`) and the spread
(`cover.crouchSpreadMult`), so a stance caught halfway is as correct as one at
rest. **The eye and the hit sphere must come down together** — `syncTransform`
asks `entities/stance.ts`, the one copy every crouching body asks, a remote one
included — or crouching makes
a bot easier to kill rather than harder, every incoming round aimed at the middle
of an unmoved sphere instead of grazing its top.

Four things take it, and nothing else may:

- **The tucked-in half of a peek at crouch cover.** What a peek IS depends on the
  kind, and the two are the same cycle on the same clock because they are the same
  decision — be shootable for a moment, then not. Round a corner the bot steps out
  sideways and stays standing; behind a low wall there is nowhere to step to, so
  the peek is standing UP in place and the stance is the whole of the exposure.
- **A reload behind cover**, of either kind.
- **`suppressed`**, unconditionally: it is the one state where the bot is not
  trying to do anything else with its body, and a corner does not stop a burst
  already walking along the wall. This is also the state that finally has
  something to *show* — "hunkered down" used to have to read as "not moving".
- **A defender holding a covered vantage on its own flag**, while alerted.

**Losing sight of the enemy from behind your own cover is what cover DOES, and it
must not drop the anchor.** The old `think` dropped it on the first tick with no
visible target and fell through to the search cue, so a bot that took cover forgot
why, stood up out of it and walked off to look for whoever had been shooting at
it — which is also why a crouch could not have worked at all, since the stance
breaks the sightline by construction and the ducking bot was always the one that
lost its target. A bot at its anchor with `memory.lastAimed` still live stays in
`engage` (or `suppressed`, which that branch is what made reachable — the whole
decision tree above it needs a visible target), and the peek cycle runs on the
remembered bearing until it stands the bot back up. Measured over three rounds a
side: the fraction of the roster in `engage` went 0.093 → 0.204 on Hollowmere,
0.089 → 0.154 on Greyfen and 0.365 → 0.421 on Coldharbour, with `hunt` falling
to match. Bots hold a fight instead of losing it and going looking.
- **A `porous` box is neither mask, and a `strut` is in no mask at all.** The
  bake skips the porous box outright: rounds go through it (that is what the
  flag means), so it cannot be hard cover for the reason above — and it cannot
  be soft either, because soft exists to steer bots toward walls and away from
  open ground, and a fence line *is* open ground with a rail across it. The
  timber that DOES stop rounds is `rayOnly` and emits no `WorldBox`, so it never
  reaches this bake either, which is right: a 0.18 m post is a thing a round
  hits, not a thing a body hides behind. (It does reach the ray queries, as
  `GameMap.rayGroups` — see `RayWorld`.) The same split is why a bot's LOS runs
  across a fence — `BattleSystem.visible` is `RayWorld.blocked`, so a bot sees
  exactly as far as its rounds reach, timber included.
- **It is a preference, not a commitment** — the same rule as `ObstacleField`'s
  push-out. A spot not reached within `cover.abandonTime` is dropped, and a cooldown
  stops the search instantly re-picking it. A bot moving to cover still shoots; only
  the tucked-in half of the peek cycle holds fire. Without both, bots walked into walls
  holding fire for the whole round.

## A bot in a tank is not a bot

On a map with armour a bot can climb into a hull — **into either of its two
seats, and two bots can be in one tank** — and when it does it leaves this file
entirely. Every part of the FSM above — cover, the peek cycle, the
crouch, the separation pass, the flow field walked a cell at a time — is about a
body standing up, and none of it survives contact with a seven-metre vehicle. So
a crewed bot is taken OUT of the fight exactly as a mounted player is, and
`systems/VehicleCrew.ts` is the second brain that drives in its place.

What this file owes it is two things:

- **`BattleSystem.aside` is the one skip test, and every loop over `bots` owes
  it.** `crewed` is a second `Set<Bot>` beside `benched` — the same exclusions
  (not respawned, not thought for, not a target, not drawn, not in a formation)
  for a different reason, and written only through `setCrewed`. Never test
  `benched.has` directly: two reasons is exactly the number at which a third one
  gets added at one call site and missed at eighteen.
- **A driver still gets its squad's ORDER.** `update` runs `applyOrder` over the
  crewed set explicitly, because a driver skips the think pass that would
  otherwise refresh `Bot.objective` — and that field is what the tank steers on.
  The armour goes where its crewman's squad was going, which is why there is no
  second objective planner and no way for the two to disagree.

Unlike a benched bot a crewman is still ALIVE: it holds its ticket, its
scoreboard row and its position, which the crew slaves to the hull with
`Bot.nudgeTo`. The GUNNER's `objective` is refreshed the same way and steers
nothing — he lays the cupola gun and has no route at all, which is why only the
driver reads it. See [`vehicles.md`](vehicles.md) for the rest — the two seats,
how each crew is picked, why a tank is never a destination, why the gunner sees
infantry only, and why the player can always turn a bot out of a seat.

## Squads and objectives

**A squad is a run of `squadSize` slots in one side's block, whoever sits in
them** (`entities/squads.ts`, the one copy of the rule). A person benches the bot
in their slot and takes its place in its squad, so the other three slots are
their squadmates, on both sides of the wire.

**A bot comes back in on its squad** (`SimCore.spawnBotAt`), on a squadmate who is
a shorter WALK from the squad's objective than the spawn it would have been given
(the objective's flow field counts both), the nearest to the objective first. Each
is asked what a person's pick is asked: on foot, not under fire, hidden ground
close by (`docs/multiplayer.md`). With none, the flag or the home gate as ever. So
a squad on the attack comes back behind its own men, one falling back on its flag
does not come back out in the field, and **a person in the squad is come back in on
like anybody else**.

What it did to a round, 120 seeded rounds a map each side of it, bots alone:

| map | captures | minutes | winner's margin | team 0 wins | squad wipes |
| --- | --- | --- | --- | --- | --- |
| Hollowmere | 6.3 to 11.9 | 10.9 to 12.9 | 270 to 195 | 36% to 62% | 3.9 to 10.0 |
| Greyfen | 10.4 to 15.1 | 13.8 to 12.0 | 224 to 218 | 62% to 50% | 2.4 to 6.8 |
| Coldharbour | 8.9 to 13.9 | 12.5 to 12.6 | 260 to 235 | 68% to 68% | 1.7 to 4.3 |
| Harrowmead | 15.0 to 31.8 | 13.8 to 15.3 | 242 to 197 | 77% to 64% | 1.9 to 6.3 |
| Kurenai | 6.7 to 15.6 | 11.6 to 13.7 | 250 to 186 | 33% to 52% | 3.1 to 9.4 |
| Skarnvik | 18.7 to 39.7 | 17.3 to 18.8 | 203 to 168 | 65% to 69% | 1.2 to 4.8 |
| Cinderhaven | 13.5 to 21.8 | 15.3 to 14.3 | 141 to 114 | 61% to 50% | 1.7 to 10.9 |
| Sarab | 9.2 to 17.8 | 12.0 to 11.4 | 163 to 122 | 55% to 40% | 1.5 to 9.4 |

- **54 to 69% of bot spawns are on a mate**, and a fresh body is a third nearer
  its objective. 2.6 to 6.2% of those are dead inside six seconds; over all spawns
  it is 3.0 to 4.9%, from 0.8 to 2.7%. Nobody lands in view, but they land nearer.
- **Flags change hands about twice as often, and a squad can still be cleared off
  one.** Over 24 rounds on five of the maps a squad's stay on an enemy flag lasts
  as long as it did (13 to 22 s on average, few past a minute); more of them end
  in the flag being taken (46% to 69% on Kurenai, 50% to 79% on Skarnvik, the most).
- **If flags come to feel impossible to hold**, two levers were tried on those
  rounds and both take a little off: refusing a mate standing in the ring of a flag
  that is not ours, and ten seconds between two spawns on one mate. Neither is in.
- A share of wins is good to about 5 points on 120 rounds. The tick's mean is
  unmoved within a few microseconds (0.11 to 0.12 ms on Sarab).

**A squad a PERSON is in has a leader, whose order outranks the planner**
(`SimCore.leaderOf`, `ConquestSystem.orderSquad`). An order is a FLAG and nothing
else, since a flag is the only place there is a flow field to.

- **The leader is whoever the lead was GIVEN to, and otherwise whoever has been in the
  squad longest**, worked out from the join order, so it passes on by itself when they
  leave. Dying does not move it, nor a new round.
- **Only the leader gives it away** (`SimCore.appoint`), to any squadmate. Given to a
  BOT it means the planner chooses: the order goes, and anybody in the squad may take
  the lead for themselves, or an idle hand-over would be for good. Under another person
  the order stands. A person who sits down in that bot's slot has its lead too.
- A squad with no person in it has none, and is the planner's: **only a
  person can change an order**, so no `simulate` or benchmark fight can move for one.
- **An ordered squad claims its flag before any other squad chooses**, so the rest
  spread round it by `claimPenalty` as they do round each other.
- **An ATTACK ends; a DEFENCE does not.** Which it is, is who owned the flag when the
  order was given. An attack is done once the flag has been ours with no enemy on it
  for `squad.orderQuiet` (30 s), or a forgotten order would park the squad there all
  round. A defended flag that falls is gone back for.
- It reaches the bots in the step it is given (`BattleSystem.squadOrdered`), one
  coming back in on that step included, and a new round clears it.

**With no order given, a led squad stays near its leader.** While they stand it is
planned from where THEY are and not from the middle of its bots
(`BattleSystem.squadLeaderAt`), and the flag they are standing on is worth
`squad.leaderOn` (110) more. The place alone was not enough, distance being worth at
most 85 across a map. A scripted person walking between flags, 45 s on each, five
rounds of 15 minutes a row:

| | squad on the same flag, Sarab | Cinderhaven |
| --- | --- | --- |
| planned from its bots, as it was | 44% | 19% |
| planned from the leader, no bonus | 35% | 36% |
| bonus 60 | 53% | 56% |
| **bonus 110** | **77%** | **89%** |
| bonus 160 | 100% | 100% |

At 110 a flag of ours about to fall can still call them away; at 160 nothing can. It
is the flag they WORK: on maps this size they are often still walking to it.

**Orders are not a free win.** A person parked at home out of the fight, ordering the
squad by a simple rule (the flag not ours with fewest enemies on it), against the same
person ordering nothing, 60 rounds a row: won 53% against 40% on Greyfen, 15% against
12% on Hollowmere, 23% against 23% on Kurenai. Shares that size are good to about 9
points each, so Greyfen's is a lean and not a finding. A person who reads the round
better than that rule is not measured.

**Squad orders are planned as a group** (`ConquestSystem.planSquads`), on their own
2 Hz timer rather than per bot per think. What it replaced was `ranked[squad %
ranked.length]`: squad N took the Nth-best flag, so a team with two squads only ever
pursued its top two objectives, could never choose to defend (an owned flag scored a
flat −30 however close it was to being lost), and re-sorted the point list 80 times a
second to do it.

- A claimed point is **penalised, not excluded**. When the round hinges on one flag,
  two squads stacking on it is correct; forced spreading is what sent bots wandering
  away from the fight that decided the game.
- **`ControlPoint.present[]` is finally read** — an owned flag with enemies on it
  scores a defence bonus scaled by how far the meter has slipped.
- **Distance is a fraction of the MAP, not a rate per metre.** The penalty is
  `distance / diagonal * squad.distancePenalty` (85), which is exactly what the
  retired flat 0.25/m was worth across a 240 m map and therefore leaves the two
  valleys where they were. Written the old way it was a statement about a map
  size that the four scores it is weighed against — a neutral flag's +40, an
  enemy's +70, a contest's +50, `switchMargin`'s +30 — do not make: on Sarab's
  900 m square it was worth 300 points across the map, so no tactical term could
  outvote it. Every squad took the flag nearest its own centroid, `defend`
  follows from owning what you picked, and `hold` is a covered vantage — so a
  squad that captured its home flag stood on it for the rest of the round.
  Measured headlessly over 400 s: **36.5% of live-bot samples stationary with
  33.0 points of that defending nothing, and 23.6% of bot-time in `capture`
  against Hollowmere's 1.5%**; normalised, 9.2% stationary, none of it
  defending, 3.1% in `capture`, and the round's flag captures went 8 to 16.
  Anything above ~110 puts distance back in sole charge at every scale.
- **Defending is a posture, not a destination.** `Bot.think` takes a `BotZone` (`none`
  / `contest` / `hold`): `contest` keeps the old drift, since bodies in the circle are
  what move the meter, while `hold` takes a covered vantage and watches. **`hold` is
  checked before the search cue** — a defender that hears a shot and walks off to
  investigate has abandoned the only thing it was there to do.

## What a team tells itself, and what it remembers

`SquadRadio` is one board per team, held by `BattleSystem`, cleared on
`reset` — a team's memory is a ROUND's memory, and last round's marks would
float over geometry that no longer exists. Bots reach it only through
`BattleCtx`. It carries two things and both are **cues, never knowledge**:
neither is allowed into `BotMemory`, because everything in there feeds `hasCue`
and would turn a cue into a SEARCH.

**A contact call is a LOOK.** A bot with eyes on an enemy calls it to its own
squad — the squad and not the team, since a team-wide broadcast turns one
sighting into sixteen bots converging on one grid reference, which is the herd
rather than the fix for it. A squadmate acts on it only when it has nothing of
its own to look at and only inside `engageRange`, and what it does is turn its
head and widen its cone. Against a directional acquisition cone that is most of
what being warned is worth: the enemy who walked past an unaware bot is now
walking into one that is pointed at them. **Making it a destination instead was
measured and rejected** — it put Greyfen's roster in `hunt` 63% of the time
against 39%, halved the time spent fighting, and cost the flags the difference.
Where to walk is the squad's objective, and a SHOT is what changes it, which
`hearGunshot` already does.

**A hazard mark is where this team keeps dying.** `Bot.onDied` — a callback,
because there are three kill paths and exactly one death — puts the body's
position and the bearing it fell to (`deathFrom`, which the ragdoll already
needs) on the board. Deaths inside `hazardMerge` reinforce the existing mark
instead of adding one, which is what turns four bodies on a street corner into
one strong mark and keeps `hazardMax` from being spent by a single firefight;
marks fade over `hazardMemory`. Inside `hazardRadius` a bot does three things
at once, and they are one behaviour: it drops the sprint to a walk
(`hazardCaution`), it looks at the bearing the fire came from, and
`smoothHeading` bends its route AROUND the mark rather than through it
(`hazardSwerve`, a lateral push exactly like `wallHug`, never a retreat — a bot
pushed straight back would stop advancing).

**That swerve is the whole of "come in a different way".** There is one route
graph and no second one to pick, so the alternative is made by bending the only
route there is: a squad cut down crossing the square comes round the edge of it
next time, slower, looking at whatever did the cutting.

Both are ray-free and allocation-free, like the rest of perception, and every
position on the board is jittered per LISTENER rather than per call — the same
fix `hearGunshot`'s jitter needed, and for the same reason.

## Squads walk as a line, not a column

**Herding is made in three places and each needed its own answer.** Measured as
the fraction of living bots with a friendly inside 3 m, averaged over 240 s
rounds:

| map | before | after |
| --- | --- | --- |
| Hollowmere | 0.321 | 0.130 |
| Greyfen | 0.251 | 0.082 |
| Coldharbour | 0.334 | 0.150 |

Three 240 s rounds a side per map at `Regular`, through `SimCore` — the
harness `npm run simulate` drives. Read it beside the engage fractions above
rather than on its own: the point is a squad that spreads without fighting less.

- **`movement.spacing` (5 m) is the formation, and it is the dominant term** —
  ablating it alone puts Coldharbour back to 0.385 and Hollowmere to 0.288.
  It is NOT `bots.separation` (1.5), which is de-penetration: two bodies' width,
  all this used to be, and the reason four bots on one flow field marched down a
  single line two metres apart. Both fall out of the same pairwise pass, the wide
  one is deliberately the weaker (`spacingWeight`), and a corridor narrower than
  the spacing simply wins once `tryMove` slides the push along the wall.
  De-penetration is owed to everybody; the formation is owed only to our own
  side, because an enemy at four metres is a fight and not a queue.
- **`spawnJitter` (1.5 s) breaks up the wave.** `conquest.respawnDelay` is one
  number for everybody, so a squad wiped together walked out of the gatehouse
  together. It only ever ADDS, which keeps the corpse's sink margin intact.
- **The hazard swerve stops a team re-forming on the same line into the same
  killing ground**, which is a different thing from spacing and does not show up
  in the 3 m metric — it shows up in where the route goes.
- **Cover anchors are claimed.** The bake is a lookup over a static map, so four
  bots under fire from one bearing were handed the same corner. `findCover` skips
  any cell within `cover.claimRadius` of a squadmate's anchor, and the claim IS
  the anchor rather than a reservation kept beside it — so nothing has to be
  released and nothing can go stale.

## Movement texture and skill

**None of this moved the AI's frame cost anywhere it matters.** `battle.update`
for the whole roster, timed inside the same rounds: Hollowmere 0.282 → 0.317 ms,
Coldharbour 0.276 → 0.341 ms, Greyfen 0.476 → 0.458 ms. The new per-frame work
is the wider separation term and the radio's decay; everything else — the claim
scan, the hazard and contact lookups — is on the think tick, which is budgeted.
What the remaining delta mostly buys is fighting: a roster that holds contact
fires more rays than one that keeps losing it, which is why the engage fraction
belongs beside any timing taken here. Judge a change against the pair, or the AI
getting BETTER reads as the AI getting slower.

**Movement texture is heading, speed and facing only.** Two measured results worth
keeping: `NavGrid.steerAhead` plus heading smoothing cut mean path curvature by ~27%
(`steer` returns the direction to the next 8-neighbour cell *centre*, which is why
bots walked flow fields as a visible 1.5 m zigzag); and the per-bot lateral weave
spreads a squad (+95% mean separation) but is itself a source of curvature — at a 5 s
period it put back *exactly* the wobble the smoothing removed, and 11 s keeps the
spread and the straightness both. Retune one, re-measure the other. Smoothing runs
**before** separation and the stuck watchdog, deliberately: the watchdog's sidestep
is what frees a bot wedged behind a tree.

**`Bot.yaw` is where a bot LOOKS; `Bot.bodyYaw` is where its feet point; and the
legs step whichever way it is actually GOING.** The rig hangs off a single root yaw,
so before the split a bot aimed its whole body at whatever it was tracking and one
strafing across a doorway walked visibly sideways. `animateSoldier` takes a `twist`
for the look-minus-feet difference, applied at `torso` with the head taking a share
on top, and `SoldierMotion` reads the travel off the FEET's own frame, so the gait
steps forward, sideways or back as the body really moves ("Boots on the ground",
below, is what a step is). **Where the feet point is
a policy with three continuous bands** (`Bot.update`): travel within
`movement.faceTravelArc` of the look, the feet follow travel; a sidestep, they stay
turned `movement.strafeTurn` into it; a retreat, they come square to the look and the
legs backpedal. They used to follow travel whatever the look, which twisted a firing
bot to its limit and then dragged its hips round. Four rules: the twist is
**clamped** to `CONFIG.bots.movement.maxTorsoTwist` and past it the hips come round
with it, or the shoulders end up on backwards; a **stationary** bot's feet converge
on its look direction; **perception reads `yaw`, never `bodyYaw`** —
`BattleSystem.inView` keys off `Bot.facing`, and where a bot points its feet must not
change what it can see; and **a bot and a remote person are posed by the same
`SoldierMotion`** off the same observables (ground covered, rounds leaving, a
magazine going in), so nothing in the animation says which slots are AI. The one
input only a bot has is `alert` — rifle up and no sprint carry while it has a
target or is searching — which is offline-only because over the wire every body is
a `NetSoldier`. This is still not a lean — the crouch is a stance
of its own and lives with the cover it is taken behind, above.

**Skill is one scalar per bot** (`BotSkill.profileFor`), resolved into a `BotProfile`
once at assignment and never per frame — `CONFIG` is `as const`, so lerping at each
use site would need an annotation everywhere. It is drawn **per squad** from a seeded
generator, because an elite squad and a green squad is something a player can read
where salt-and-pepper skill inside a squad is noise. Difficulty tiers slide the
distribution's centre and hold its width, so every tier still contains aces and
rookies.

**A bot holds TWO random streams, and only one of them is the round's.** Its
movement personality — the weave, the pace, the grenade timing, everything
`Bot.rand` decides — is on a CONSTANT seed off its pool slot, deliberately, and
`BattleSystem.reset` restarts it on that same constant every round, so a round
never walks on from where the last one stopped drawing. Where its ROUNDS go is
`Bot.shotRand`, the round's stream for its slot (`systems/RoundRandom.ts`,
`STREAM.botShot`), handed in by `buildPool`. **The two must not merge**: a cone
drawn from the movement stream would make where a bot walks next depend on how
many rounds it has fired. Whether the movement stream should take the round's
seed too is an open game-feel question (`BABYLON_EXIT.md`, "Decisions that are
yours"); the skill draw stays constant regardless, or balance is chance.

## Boots on the ground

**A soldier's stride is a real one.** `entities/gaitTable.ts` is a human stride at
each of eight speeds, 0.6 m/s to 7: where the boot is ahead of the hips, how far off
the ground, how it is pitched, and how the hips rise, sway, turn and tip over it. Both
drivers of a body read it through `soldierGait.ts`, by phase, blending the two rows a
speed is between. It replaced one sine wave down both legs, which had a jog that never
left the ground, hips that never turned, and a planted boot sliding at up to 0.9 m/s.

- **One length, or it skates.** The phase is advanced by ground covered over
  `strideLength`, and every boot's path is scaled to that same length, so a boot that
  is down goes back under the body exactly as fast as the body goes on. A change to
  how long a step is belongs in `strideLength` and nowhere else.
- **The boots come first and the legs are solved to them** (`standLeg`, two links,
  exact in the order the joints compose). It is what makes one path do for a walk, a
  sidestep, a retreat and a crouch, and what lets the boot be moved to the ground after.
- **The roll is not in the path.** `ahead` and `lift` are the boot's as if it lay flat
  and `pitch` turns it about its heel or its toe (`bootRoll.ts`, which the fit reads
  too), so any blend of two rows is on the ground when both are, and never in it.
- **The left boot comes down at phase 0 and the right at pi.** That is the footfall
  `SoldierMotion.step` reports, and why rows can be blended at all.
- **What is measured and what is not.** Walking (0.6 to 1.8 m/s) and running (2.5 to
  4.5) are averages over six walkers and six runners, 1,502 strides of the running. The sprint row is the
  3.5-to-4.5 change carried on to 7, at a sprinter's cadence and ground contact.
  Backward is the forward row played in reverse, which is what walking backward is,
  shorter, lower and flatter. Sideways and crouched are made by hand (`evenly`, `LOW`). The recordings have no
  upper body in them: the chest's turn against the pelvis is a share of the pelvis's.

**`FootPlant` (`footPlant.ts`) is the rest of it, and it is the page's alone.** The
table stands still under a body going steadily straight on; a body that turns, starts,
stops or changes pace is what is left. Each boot is held to the spot it came down on
until the stride takes it up, and makes up what it is out by in the air. A STANDING body
whose feet are out from under it by 11 cm or 24 degrees picks one up and puts it right,
one at a time, so a body turning on the spot steps round. Within `footing.range` of the
camera the ground is asked for under each heel and toe (`world/groundNear.ts`), so a
boot lies along a slope, and the hips come down, at most 12 cm, for the leg that would not
reach.

**It may not reach an outcome.** A bot's muzzle is replayed from the pose BEFORE it, on
an authority with no rig at all. That is allowed because nothing on the muzzle's path
(`body`, `torso`, `gun`) is the legs', and the gait's own part in it, the hips' height
and sway, is in the pose and replayed (`soldierMuzzleToRef`).

**Measured** on the rig's own joints at 60 frames a second, a planted sole's speed over
the ground: 0.01 to 0.07 m/s at the median from 0.8 m/s to 6.9 straight on, 0.05 in a 4 m
circle at a jog, 0 turning on the spot, 0.03 backward and 0.21 to 0.26 straight sideways
at a jog, 0.08 crouched. In a round on Harrowmead's hills 2,829 readings of
a held boot were 0.1 cm off the ground at the median and 3.9 at the worst. Forty-eight
bodies cost 0.15 ms a frame, posed and planted. What still slides is a CROUCHED
sidestep, at 0.9 (`FINDINGS.md` 79).

## Going a way the body is not facing

**Nobody runs sideways: the LEGS turn, and the chest does not** (`legsTurn`). A body whose
travel is off its feet turns its legs toward it, by up to 26 degrees at a creep and 60 at a
run, and its hips most of the way with them (`SoldierJoints.bodyR`), so a strafe is mostly a
run and only the rest of it a sidestep. The rifle stays on the look.

- **Past 115 degrees it is backing up**, and the legs turn so that the travel is behind them.
  It goes back to going forward at 97 and not at 115 (`backing`), or a body strafing on that
  line would throw its legs from one side to the other.
- **`torso` hangs off hips that have turned**, so its yaw has `bodyR` taken out of it, and
  anything new that wants the chest's yaw off the feet adds the two.
- **A leg is never more than `OFF_CHEST` from the chest**, planted boot and all, because the
  hips' yaw in `RAGDOLL_LINKS` (1.35 rad) is measured off the chest and a body can die there.
  Those ranges were 0.9, and a strafing bot whose feet lagged its look was already past them.
- **The stride counts only ground covered the way the legs are going**
  (`SoldierMotion.step`). A body thrown into reverse is braced until it has stopped; counted
  whole, that ground was covered in strides a hand long and the legs spun.

**A crouch that goes somewhere bends at the waist** (`STOOP`), which brings the hips up 5 cm
and gives the legs room, with the head where `stanceEye` has it. Past that the rifle is at the
belly. **A bore that lies across a bent chest is solved for and not subtracted**
(`solveSoldier`): the plain sum was several degrees off the look, and more the further the back is bent.

## Weight, and one soldier from the next

**A body is thrown the way it is pushed** (`SoldierMotion.push`): forward into a start,
back against a stop, into a turn, all three being one thing, how far its velocity is from
its velocity of a moment ago. Bodies here go from nothing to a jog in a frame, so a lean
read off the acceleration would be a spike a frame long; two eases of the velocity, one
fast and one slow, give a lean that is there in a tenth of a second and gone in one,
and the same at 30 frames a second and 144. At a jog a start is 10 degrees.

- **It leans about its CHEST and never about its feet.** The boots and the hips go out
  from under it (`TRAIL`, `SWING`) and the helmet stays, because the head is shot at where
  `stanceEye` says it is. Leaned over its feet, a body in a steady turn carried its helmet
  16 cm from there against 10. A change to either owes that measurement.
- **A shouldered rifle holds the look through all of it**: the lean, the nod and a rolled
  chest's tip are taken back out of `gunX`. Between rounds the bore is within 2 degrees.
- **What hangs off the hips is late.** The chest nods and a rifle that is not shouldered
  hangs back by how far the hips have come since a moment before (`StridePose.late`).
- It is in the POSE, so a bot's muzzle is replayed with it, bit for bit the rig's.

**No two are in step** (`soldierBuild.ts`): the length of a step, the bend of the back,
how wide the boots go, how far the shoulders turn, how low the rifle hangs, how hard the
body throws itself about, and where in a stride a life begins. **A build is the SLOT's**, so
it says nothing of whether a bot or a person is in it, **and it is a picture**: a `Bot` is
`PLAIN`, and no build changes how fast, tall or wide a body is.
