# The world: maps as data, and the valley rim

How a map is declared, built, seeded and bounded — layouts, environments, the
heightfield, scatter, the two merges and the rim. Split out of
[`CLAUDE.md`](../CLAUDE.md), which keeps the summary and the two rules that
outrank everything here (visual/collider separation, and mesh metadata); this file
is the contract for `src/world/`.

## The map is data, not code

`src/world/hollowmere/layout.ts` is the entire level: placements (`{ kind, x, z,
rotY, params }`), scatter regions, control points, spawns, and the
water/grass/terrain rects. `BuildingKit` supplies the parametric pieces and
`MapBuilder` consumes the layout; neither special-cases Hollowmere, so **a second
map is one new layout file plus an `EnvironmentSpec`**. The vocabulary those files
are written in (`Placement`, `ScatterSpec`, `TerrainRect`, `MapLayout`) lives in
`src/world/layout.ts`, not beside Hollowmere's data — a new map must not import its
types from its predecessor, and `MapBuilder.build(layout, env)` takes both as
arguments for the same reason.

**The two halves are paired in `src/world/maps.ts`, and it plus
`scripts/collision-hash.mjs`'s `MAPS` (which `scripts/check-maps.mjs` reads) are
the only existing files a new map
touches.** A `MapDef` is `{ id, name, layout, environment, collision }`; `MAPS` is
the registry
and `DEFAULT_MAP` is the fallback. `Game` holds one `mapDef` field (`Game.mapDef`) and
reads both halves off it. Nothing outside `maps.ts` may import a map's own modules.
**A new map also owes a GENERATOR among its new files**:
`scripts/generate-<id>.mjs`, taking `--out <dir>` (writing the two files there and
nothing in `src/`), since `npm run maps:check` re-runs one for every row in
`collision-hash.mjs`'s `MAPS` and fails the build on a map without it — the
generators being the only way to author a map (`BABYLON_EXIT.md` X5.3,
`docs/build.md`).
The shipped maps are **Hollowmere** (a moonlit night), **Greyfen** (a jungle morning under
a breaking storm), **Coldharbour** (a harbour town on a bay before dusk), **Harrowmead** (a
farming vale at sunset in high summer), **Sarab** (a desert town an hour
before noon), **Cinderhaven** (a harbour town on a volcanic island, at
night) and **Kurenai** (a temple town in a mountain valley as the maples turn,
forty minutes before sunset). Greyfen
was forked from Hollowmere's layout, cleared back to a blank valley and rebuilt
as a jungle one — first as the **manor** on flag C and a forest over everything
else, and now SEEDED (below) as a valley with places in it.
Coldharbour was written from nothing and is the one that pushed on what a map is
allowed to be — see the next section — and has since been RE-LAID by a
generator (`npm run coldharbour`) from a 5 x 5 grid of avenues into a harbour
town round a low-water bay; see **Coldharbour's bay** below. **Harrowmead** is the fourth and the
largest: 400 m of rolling, hedged country written
from nothing on Coldharbour's precedents — its own `size`, a `fogEnd` past its
own diagonal, a `shadowWindow` of its own — with the sightline work done by
GROUND rather than frontage, and a stream carved to a constant bed so one flat
`WaterRect` is wet along its whole run. It is also the map that needed a second
TREE: a valley dressed in one conifer reads as forestry rather than farmland,
so the hedgerow ash (`buildAshTree`) stands over its walls and fences, and the
line of standards is what makes a boundary legible from the far end of the look
it breaks. It is also **the map with no wall around
it**: the fields run on past the play square and a leash brings you back, which
is its own section below.

**Harrowmead was typed for four years and is SEEDED now** (`npm run
harrowmead`, on Sarab's precedent), and the reason is general rather than
local: a hand-kept layout and a hand-sculpted floor drift apart the way any
two hand-kept copies of one idea do. The church had come to stand across the
stream with its floor drawn under the water, a cottage stood in the bank, two
roads ran straight through the brook with nothing to carry them, and half the
village turned its front doors to a hedge — none of which crashes, so nothing
caught it. The generator designs the brook, the village and the fields
together and CHECKS what hand-editing did not: no building on a road, in the
water or on a slope, **every front door (a builder's local -Z) opening onto a
street, a yard or the green before it meets anything solid**, and no road in
the water except at a declared ford. Its header carries the rest; the one
number to know from outside it is `blockSize: 200` — the whole square is
inside its `fogEnd`, so a merge block buys no cull and costs a draw per
material, and at 48 the village ran 122 fps where 200 runs 244.

**Hollowmere is seeded now too** (`npm run hollowmere`), on Harrowmead's
generator at this map's scale and for the same reason: it had been typed a
placement at a time over a floor that was flat but for two scraped basins, its
streets were a grid of rectangles that stopped in fields, its houses faced
whichever way the last edit left them, and every piece of relief the flags were
designed round — the chapel's terrace, the creek's two embankments — was a BOX.
The generator lays the valley first (north high, the moor and the bog low, a
real hill under the chapel and a real dell under the mill), then a street
network of paths the village is built along, and holds every building to the
same four refusals Harrowmead's does. Two things are its own. **The floor's zero
is the MIST's datum**, because `mistHeight` is an absolute falloff: the village
stands just above it and keeps the mist it had, the dell, the moor and the bog
shore sit below it and drown, and the chapel's crown stands clear.

**Greyfen is seeded now as well** (`npm run greyfen`), and what it was missing
was not a street network but PLACES. The forest was right — dense, dark, a trunk
every few metres — and it was all there was: between the five flags the valley
was one texture of trees, the odd ruin and a hut. The generator keeps the forest
as the default state of the ground and cuts the valley's places out of it — the
Landing at the confluence, the manor's walled garden and kitchen yard, the stilt
village on its lagoon, the ferry and the mission, the sawmill, the old city in a
hollow under a ridge, the temple on a real hill with a broken precinct wall and a
paved processional way, a dug-in camp, an outpost at each home — on a floor with
relief it never had. Four things from it are general:

- **The forest is sown THROUGH solid claims, and a log is not.** A jungle stand
  that must clear every wall leaves a bare ring round every building, which is a
  clearing nobody cut; so the lattice's stands skip solid claims and let
  `findSpot`'s burial test refuse the trunks that would stand in a collider. That
  test is a POINT, though, and a five-metre buttress log lying half across a wall
  is not buried at its centre — so the log alone is kept to stands clear of
  every structure (`buried.mjs` caught the one that was not).
- **A lit fixture costs a slot EVERYWHERE until there are sixteen.**
  `LightingSystem` picks nearest-first with no range cull, so ten lamps at the
  far end of the map fill ten slots at this end, and each is paid per pixel. The
  first pass lit its new places like a village at night and lost 13-26% of the
  frame at every flag against the old map's five lights; removing the lit
  classes one at a time found it, and a MORNING map keeps ten — the manor's, one
  camp drum, the camp look-out's basket, one sawmill kiln and the boathouse. A
  map adding lit dressing owes that measurement.
- **Where a flag's reinforcements start is a balance lever as strong as the
  flags' positions, and it is the GROUND round the flag now.** A body comes back
  anywhere within `conquest.spawnArea.radius` of a flag that no enemy can see
  (`systems/SpawnGround.ts`), so the authored spawn point no longer steers a
  round: what does is how much walkable, hidden ground a flag has on each side.
  Measured over 40 to 120 bot rounds a map, before against after: Hollowmere
  came closer to even (side 0's share of flags held, 39% to 48%) and no other
  map moved by more than about twice its batch's own spread. The lesson below was learned
  while the point was where everybody appeared, and still says how to measure.
  The re-lay first ran 26-10 to Redline over 36 bot rounds against the old map's
  17-19, with every nav distance within 6 m of the old; lowering the manor's
  terrace, the temple's hill and adding cover each moved nothing. What moved it
  was B's spawn: the old map had it on the flag's east side, toward the manor, and
  the first pass put it 11 m further west — so every Valeguard reinforcement bound
  for C started further away. Put back on the east side, the same layout ran 18-18.
  **Measure per-flag hold time, not wins**: a batch of twelve swings from 9-3 to
  1-11 on identical files, while each flag's share held to within ten points.
- **A long, narrow pool is a CAPSULE, not an ellipse.** Scaling an ellipse's
  distance by its short radius stretches its bank by the aspect ratio along its
  length — the lagoon's 5 m bank ran 26 m down its axis and drowned an outpost.

**Building it found the scatter's burial test blind to the floor.**
`MapBuilder.insideCollider` measured a prop's height band from its region's `y`
alone while the boxes it tested against are in world height, so on raised
ground a low prop read as standing metres below a wall's footing and was sown
inside it. It now measures from where the prop will actually stand — the
region's `y`, the floor at the spot and the road over it, the sum
`scatterRegion` places it at. Counted off the bakes, blocking props inside a
structure's collider went from 63 (46 on Cinderhaven's slopes, 15 on Sarab, 2 on
Hollowmere) to none on any map, and the dressing on those three, Harrowmead and
Kurenai re-rolled with it.

**Sarab is the fifth and by a wide margin the biggest: 900 m of PLAY inside
1500 m of ground**, which is 5.1 times Harrowmead's playable area. It is the map
`ENGINE_UPGRADE.md` was written to make possible and the first that spends most
of what that document bought: it states `blockSize` and `terrainBlock` (96, S6),
`surfaces: 5`, a `fogEnd` of 560 INSIDE its own 1,273 m diagonal — the first
time block visibility has had anything to cull on any map here — and a
`bodyDrawDistance` of 300 inside that, which nothing else in the tree states.
Its ground is six passes laid over one another — dunes with three knolls in
them, each district flattened dead level, the whole SOUTHERN group flattened to
a terrace 2.6 m below the rest and the Martyrs' shelf 7 m above it, a flood
bench levelled either side of the watercourse, the wadi cut through all of it,
and last the TELL, the citadel mound the old town grew round; its boundary is
Harrowmead's open one at nearly four times the margin, for a different reason
(see that section). It also needed a fourth VERNACULAR — `kit/desert/`, whose
flat WALKED roof is the first in this kit and is what makes a town of them a
second surface over the whole map — and one scatter prop, the date palm.

**It is laid out as a real town of its region rather than as quarters on a
grid**, and the re-lay that made it one found three rules general enough to
keep. **A town is ROWS, not plots**: the first layout stood one building on
each 26 m plot with sand all round it, so 900 m of town read as houses
scattered on a beach; `houseRow` in the generator stands houses shoulder to
shoulder along a block's edge, two rows back to back in every block, and the
blocks come from cutting a quarter across its longer side until each is two
rows deep (`subdivide`), which is why every junction in the old town is a T.
**A lane is a ROAD**: a gap between rows drawn in the same sand as the desert
reads as a crack rather than a street, and the door check needs a street to
find, so every lane the quarters cut is a `road` (cobble inside the walls,
dirt outside), clipped where a set piece already stands across it. **A door
opens onto a street or onto open ground, or the house is not built**
(`doorClear`): the audit found 87 doors onto walls in the first layout, and a
rule enforced while the rows are laid is the only one that survives a re-roll.
The TELL is the other half of it, and it is ground rather than kit: a summit
ten metres up with the Great Mosque (flag A) inside the citadel wall, a terrace
ring of houses at five, and a glacis below that carries terraced gardens
rather than buildings, because a placement samples the floor once and a slope
is somewhere only a wall or a palm can stand.

**A WALL IS A LINE, and an enclosure is whole or it is not built.** A wall run
placed as one candidate is refused whole when either end touches anything, and
a road claims a metre and a half past its kerb — so the piece beside every gate
went, and every compound side near a lane, and 156 of 353 runs became stubs
standing in the sand. `wallLine` walks the line and cuts it only where
something actually stands across it (a road through a wall is a gate the
road's width), and `enclosure` takes back every run it laid when it could not
lay most of what it asked for. **And every wall belongs to something**: the
country outside the town is farm HAMLETS on the tracks out of it — a house in
the corner of a walled yard, placed first, the yard only if the house stood —
walled gardens down both banks of the wadi with a party wall between each plot —
a date GROVE at the foot of one in three and open crop in the rest, because palms
sown evenly over the whole belt read as a plantation and hid the wadi — and the burial ground beside the caravan road out of the west gate,
never in front of it and never inside the walls.

**The wadi runs dry except in the three basins deep enough to have kept
something**, and the fourth body is the BIRKAT, a reservoir dug into the west
quarter. Both are worth knowing about outside this map, because the rule they
found is general: **water in this engine is a hole in the FLOOR with a plane
over it**, since `WaterSystem.bakeDepth` reads depth, shore and probe site off
`TerrainField` and off nothing else — so a tank built out of boxes holds
`CONFIG.water.surfaceY` of water over whatever the ground under it happens to
be, which is a membrane rather than a pool. And **what a body of water LOOKS
like is whatever its reflection probe can see**: at any angle a standing player
sees a pool from, the Fresnel is nearly all mirror, so an open pool on a bright
map returns pale sky in every direction and reads as a salt pan. The birkat has
a walled precinct round it for that reason before any other; see `BIRKAT` in
`scripts/generate-sarab.mjs`, which carries the measurement.

**Its layout was SEEDED rather than typed** (`npm run sarab`), which is a first
here and is argued in that script's header: a 900 m town is some hundreds of
buildings whose only interesting property is that none of them overlaps, and its
floor is fifty thousand numbers. What the script emits is an ordinary layout
file, and the script is its only author: a change goes into the script and is
re-run, and `npm run maps:check` fails the build on a byte the committed file
differs by (the map editor that once patched it is gone, `BABYLON_EXIT.md`
X5.3c).

**Cinderhaven is the sixth and the biggest: 1,500 m of PLAY inside 2,000 m of
ground**, 2.8 times Sarab's playable area, seeded by `npm run cinderhaven` on
Sarab's precedent and fielding the same 24 a side. Seven things about it are
new here rather than borrowed, and each is written up where it belongs:

- **The FLOOR is the level.** Every other map in the tree is a town on ground;
  this one is ground with a town on it, because an island's shape decides what
  is land at all, where the water goes and which slopes sever their own nav
  links. `heightAt` in the generator is five passes in a fixed order — a
  harmonic coast, a 120 m cone MASKED by that coast so it rises out of the
  water as a sea cliff, CINDER BAY cut through both, CHAPEL ROCK raised in the
  middle of the bay AFTER the cut (raised before it, the cut flattens it), and
  the districts levelled last — and the generator refuses to write a floor
  whose steep land is anywhere but the two places it is meant to be. **It
  proves the floor BEFORE it places anything on it**, which is the other way
  round from where it started: a generator that lays two hundred buildings and
  then finds its own ground unwalkable reports the first set piece that could
  not find dry ground, which is a sentence about a chapel when the fact is a
  coastline. `--probe` prints the floor as a plan and a section and stops.
- **The island is a C and the BAY is what bends it** — a basin 600 m across
  with a mouth half that, two arms curling round it, a town on two shores and a
  control point on the rock in the middle. The whole bay is 2.6 m at worst, so
  that middle flag is WADEABLE from either side: there is no swimming in this
  engine, and a body of water nobody can cross is a hole in the map rather than
  a feature of it. The generator proves the wade rather than asserting it — its
  flood fill has never heard of water, so the rock being REACHABLE is the
  proof that the bed links.
- **A waterfront is DERIVED from the floor, never authored against it.** The
  generator marches the finished ground outward from the middle of the bay,
  finds where it actually crosses the sea on each bearing, and places the
  Strand, the bay road, every jetty, boat shed, quay wall and lamp a stated
  distance inland of THAT. What is authored is an ARC and a SETBACK, which are
  the two things that are decisions; the shoreline moves whenever the bay's
  radius, the foreshore's slope or a district's level does, and a coordinate
  typed against it would be quietly wrong after every one of those with nothing
  in a screenshot to say which. Two rules fell out of building it that way: a
  district may not level ground the bay has taken (or a skirt fills the harbour
  in and the shoreline becomes the town's rather than the floor's), and **a
  foreshore has to be as long as the ground behind it is high** — a fixed beach
  that links on a 10 m shelf is a 0.47 gradient where the same water meets a
  26 m volcanic apron.
- **The sea is eight rectangles that TILE, as a pinwheel inside a pinwheel.**
  See the water section below; the short version is that a `WaterRect`'s
  reflection probe stands at the depth-weighted centroid of its wet cells, so
  one rect over an island plants a cube probe inside a mountain — and a SEAM
  between two rects is where the mirror changes, so a partition must not put
  one across open water anybody is looking over. The bay, its mouth and the
  whole eastern sea are one rect; the three carrying the open sea meet only out
  past the coast; and the outer four are the OCEAN, which is what closes this
  map instead of a rim.
- **The key light comes out of the MOUNTAIN**, which is what puts the sky's one
  bright disc and every shaft the air scatters over the crater — see
  `cinderhaven/environment.ts`, which owns that argument and the measurement
  behind its `fogEnd`.
- **It has a KIT of its own** (`kit/harbour/`), and it is the first map in
  the tree to get one AFTER shipping. Coldharbour got `kit/city/` and Sarab
  got `kit/desert/`; the island was built out of the village set — cottage,
  townhouse, barn, mill, boathouse — which is most of why a volcanic harbour
  town read as Hollowmere with more water in it. **A map does not feel like a
  place because of how MANY buildings are on it; it feels like a place because
  the buildings are the ones that place would have built.** The set is seven:
  a smelter, a lighthouse, a quay crane, a drying rack, a careened hull, a net
  loft and a salt pan, made of three materials and nothing else — the basalt
  the island IS, tarred timber that arrived by sea, and iron a week after it
  landed. The rack retired a run of `woodpile`s standing in for one, the
  lighthouses retired two watchtowers standing in for lights, and the net loft
  is the building the NETLOFTS quarter had been named after for as long as it
  had been made of cottages.
- **It has a LANDMARK, and the landmark has an inside.** `smelter` is the
  Cinderworks, standing ninety metres up the Ashworks' north street so that
  the stack closes the view from the crossing: a hollow ore hall with a cart
  arch a tank drives through, a furnace block whose tap arches are the only
  light on that hillside, a 40 m stack — the tallest thing on the island by
  fourteen metres — and a charging deck six metres over the yard reached by one
  stone flight. **A landmark has two jobs and Sarab's minaret does one**: be
  legible at a distance nothing else survives, and be worth walking into when
  you get there. What lets this do both is that its height is a CHIMNEY rather
  than a room — forty metres of basalt over a hall you fight inside costs three
  collider boxes to be a horizon line and gives away no ground, because there
  is nothing at the top of it to hold.
- **Its road network is MEASURED rather than reviewed**, which is the rule most
  worth stealing for the next map. `npm run cinderhaven -- --roads` prints a
  plan of how far every square of dry, in-play ground is from a carriageway,
  and the first thing it said was that the western third of the island and the
  outside of the north arm — a quarter of the land on the map — were over
  150 m from any road at all. **That failure has no symptom in a screenshot**:
  a quarter or a run of holdings laid off the network still builds, still reads
  as a town from above, and is still somewhere a player arrives at across four
  hundred metres of open moor wondering what it is for. Three lanes closed it,
  and the generator now REFUSES to write a layout with a dwelling that far off
  the network, tests the same distance before it sows a croft (so the dressing
  runs out where the roads do rather than nine houses further on), and refuses
  a carriageway laid in the sea or up a slope the nav graph severs — a road is
  a picture, and it draws over water and over a cliff as happily as over
  ground.
- **The town is generated as a NETWORK and the houses are arranged against
  it**, which is the one part of that generator worth stealing for any other
  map that has to seed a town. A quarter is a rotated rectangle cut into blocks
  by its own streets; the streets are emitted as ordinary `road` placements and
  CLAIM their ground before any building does, so each house can be laid on the
  frontage line and turned to face the carriageway it stands on. The rule that
  makes the turning possible is that **everything in the kit with a front faces
  its own local -Z** — the shophouse and the depot are the two exceptions and
  face +Z — so a row with the wrong `rotY` is a run of blank plaster or a
  warehouse with its loading bays against a wall, and nothing in a screenshot
  says so. Two smaller decisions come with it: the claim list holds ORIENTED
  rectangles (which is also what lets the two waterfront quarters be TURNED to
  their own shores rather than to the compass — a 200 m street 7 m wide laid at
  a quarter turn has a bounding box 39 m wide, which refuses every house meant
  to stand on it), and a SQUARE claims nothing
  — its paving is laid over the streets that bound it and what keeps the middle
  clear is the flag's own ring, which is what leaves room for the stalls and
  the lamps. **The street WIDTH is also the only lever on this map that a
  vehicle reads**: the old town's lanes are 2.8 m with the houses on them,
  which leaves 5.2 m between two rows of doors — a gun truck's
  `drive.collideRadius` is 1.6 and a tank's 2.2, so the trade those two hulls
  exist for is bought without a single rule that knows a vehicle exists.

**Kurenai is the seventh: 240 m of PLAY inside 440 m of ground**, seeded by
`npm run kurenai`, eight a side and infantry only. It is the first map built
against a REFERENCE FRAME rather than against a place
(`reference-media/new-map.jpg`: a stone path under red maples, a torii, a
stone lantern and a paper-walled hall glowing in a peach haze), and what that
took was a kit (`kit/japan/`) and three props, and nothing else in the
engine. Seven things came out of building it and all of them outlive it:

- **A map's SIZE is its density and its frame cost at once, and both are
  priced on AREA.** It was first built at 750 m with all three vehicle kinds
  and twenty a side, and it read as sparse and ran slowly for one reason: 338
  placements over 56 hectares is 6 a hectare against Hollowmere's 34, and a
  620 m fog put nearly all of it — 2,400 maples of thirty-odd leaf plates
  each — in front of the camera every frame. No lever fixes one of those
  without the other: five times the buildings is five times the draw calls.
  Cut to Hollowmere's footprint with the same kit it went from 88 fps to 154
  (warm, at the centre flag, the Windows box), level with Coldharbour, and
  its build from 12.7 s to 4. **Under a haze that puts the whole square in
  view the merge block is the draw count**, so this map states `blockSize:
  120` (the play square in 2 x 2): at the default 48 it drew 445 calls at 118
  fps, at 120 it draws ~290 at 154, and neither `fogEnd` (220 against 280)
  nor `bodyDrawDistance` moved the frame at all at this size.

- **A Japanese roof cannot be slabs, so the kit grew a CURVED one**
  (`curvedRoof`): rings from the eave to the ridge on a power curve, the eave
  ring swept up at its corners, a thickness under it and a band closing the
  edge — a closed solid, because every caster must be one, and every triangle
  wound against an outward HINT with Babylon's own face-normal formula so no
  ring order can turn it inside out. Its collider is `gableRoof`'s flat slab.
- **Scatter knows nothing about water, and the generator has to.**
  `MapBuilder.scatterRegion` stands a prop on the floor wherever it samples,
  river bed included, so every grove the generator emits was checked DRY round
  its whole disc (`groveOk`). And **a basin's shore is not its radius**: a cut
  that eases out over a skirt puts the waterline well past the core, so the
  pond's rocks, placed on the radius, were all under the water until the
  generator marched outward to the real shore and stood them there.
- **A layout's scatter array has a SIZE CEILING, and it is the compiler's.**
  At 1,306 region literals (the 750 m version) `tsc` gives up with TS2590 ("a union type that is
  too complex to represent") — the prop union times two region shapes times
  the entry count. The fix was the better map anyway: FEW, LARGE regions
  (620, a 38 m lattice of 19 m discs) that may stand over buildings, because
  `findSpot` already keeps every trunk out of every collider and a road
  already refuses what grows; what a big region still owes a check against is
  water, a pad and a flag's ring.
- **A prop a map sows by the thousand is built from PARTS**
  (`world/parts.ts`) — and since BABYLON_EXIT.md X1.2 every prop is. The maple,
  the leaf drift and the bamboo clump were first built with `MeshBuilder` like
  everything else in `world/props/` then was, and some 130,000 small meshes,
  each uploaded to the device on the way to being merged away took this map's
  build from 15 s to 86 s; as parts it is 11-13 s. The maple is BLOCKING and
  built this way, and the collision bake, `npm run parity` and a live round all
  pass with it, so a blocking prop may be.
- **A floor surface is judged under the map's own sun.** At 14.5 degrees
  `dirt` and `turf` both carve plates that read as a cracked desert pan, and
  `sand` reads as dunes. Kurenai was `flat` for that reason and read as one
  dead brown sheet, so it got a pattern of its own — `loam`, rounded mounds
  of earth with NO cell field in the soil, moss pillowed over the hollows and
  decayed leaves in drifts — rather than a retune of one that carves. It
  carves deep all the same (`bumpScale` 0.08): a mound spends its depth on a
  slope where a plate spends it on a step, and at 0.025 it read as a painted
  sheet.
- **A plot levelled at its natural height is only honest on gentle ground.**
  A farm's district flattened on the temple mountain's flank made a skirt at a
  0.6 gradient, and the fix was to move the mountain into the corner so the
  precinct's skirt was not fighting a 20 m rise. At 240 m the same rule is
  what places the hills at all: each stands just outside the play square's
  corner behind its terrace, and a TERRACE's wall stands inside its district's
  core by a few metres, because a wall on the core's edge is a wall on the
  skirt and `FLAT` refuses it (`npm run kurenai -- --probe` prints the floor
  as a plan, `-- --plan` the claim list).

**Coldharbour's bay** is the re-lay of the third map, seeded by `npm run
coldharbour` on Hollowmere's generator's shape, and four things about it are
general rather than details of that map:

- **A harbour inside the play square is WADEABLE, and that is decided by the
  bed rather than by the shore.** This engine has no swimming and no slope a
  player cannot walk down, so a body reaches the bed of any water it can reach
  the edge of; a parapet is 1.0 m and a jump clears 1.6. So the whole harbour
  inside the pier is cut to low water — 0.7 m at the head, 1.1 at the mouth,
  and the generator refuses to write a floor deeper than 1.35 m anywhere a body
  can stand inside the square — and the deep water is only past the pier and
  the dock front, in the last cell before the play edge, where the leash
  already owns the question. What the shallow bed buys is the picture: the
  boats (`careenedHull`) lie over on the mud beside the quays, which is what a
  tidal harbour at low water is.
- **A quay is a CLIFF the floor is cut on, and the cut and the wall are laid
  from ONE list.** `buildQuay` hangs down from the ground at its origin and
  its deck covers the 4 m cell outboard of it, so the floor has to be land on
  the quay's line and harbour bed one vertex out — on a 4 m grid, that is a
  line ON the grid. The generator's `QUAYS` is every wall's land line, axis,
  span and water side; `heightAt` cuts against it and the placements are laid
  from it, so moving a wall moves its cliff. Where two walls meet, the deck of
  one covers the corner; where a wall ENDS against a natural shore the cell
  beside its end is a short cliff too, and the gradient check exempts the
  cells within 6 m of a deck and nothing else.
- **A quay is a cliff the nav graph severs, so a harbour walled all the way
  round is a MOAT.** The first pass quayed the east side to the play edge and
  every bot bound for the far shore walked round the head. Two natural
  foreshores — the Strand on the west, the Hard on the east — make the mouth
  of the harbour a wade, and that is a balance decision as much as a picture:
  it is what keeps team 1's walk to the old town level with team 0's to the
  station.
- **The city kit's street front is +Z** (the shophouse's shopfront, the
  tower's lobby, the depot's bays) where every other kit's is -Z, and the
  OFFICE's main door is -Z. `scripts/lib/footprints.mjs` carries that per
  kind (`DOOR_FACES`, whose first face is the front, and `FRONT_PLUS_Z` off
  it), and a terrace is laid by turning
  the front at the street rather than by a rotation. **A shophouse's plate
  must be 15.6 m deep at three storeys** (`laneFlight` throws in a dev build
  below it: a 10.3 m flight and its 2.4 m landing in half the depth less a
  wall), so a plot too shallow for one is given the low brick tower instead.

**The shipped maps, one line each**:
**Hollowmere** (a night village; no wall and no rim, and its whole horizon
costs 180 m of margin because `fogEnd` is 78 — that number is the FOG's, not
the map's), **Greyfen** (a jungle valley; no wall and no rim either, on the
same 180 m for the same `fogEnd`, and the map where a river runs out through
the margin), **Coldharbour** (a harbour town on a BAY — `size: 320` inside
180 m of ground, hills on three sides and the open sea across the fourth, a
wadeable low-water harbour cut into the middle of it, and what the first three
overrides exist for), **Harrowmead** (`size: 400` inside 1600 m of ground, no
wall and no rim — the country runs out into the fog), **Sarab** (`size: 900`
inside 1500 m of ground — a desert town, and the map `ENGINE_UPGRADE.md` exists
for), **Cinderhaven** (`size: 1500` inside 2000 m of ground and 4,600 m of sea
— a harbour town on a volcanic island, at night, the biggest map in the tree)
**and Kurenai** (`size: 240` inside 440 m of ground — a temple town in a
mountain valley as the maples turn, built against a reference frame,
`reference-media/new-map.jpg`; infantry only, and cut down from 750 m because
the same kit over three times the side read as sparse and cost 88 fps where it
now runs 154). **Sarab is the map that SPENDS the levers**, stating six of the
nine rows below, and the first to state a `ParticleSpec.volume` — the mote
field emitted around the EYE, without which `count` is a density that scales
with a map's AREA.

**There is an eighth entry in `MAPS` and it is DEV-ONLY and not a level.**
`src/world/proving/` is the generated load `ENGINE_UPGRADE.md` S0 measures
against, written by `npm run proving`. **`MAPS` is an `import.meta.env.DEV`
ternary and must stay one**: that fold is the only thing keeping 900 kB of it
out of both bundles, and a `push`, a `filter` or a `const dev =
import.meta.env.DEV` one line up would silently stop working.
`scripts/check-proving.mjs` enforces that on the end of `npm run build`, over
`dist/` and `dist-server/` both. **It has a collision bake, so the AUTHORITY
runs on it too** — `DEV_MAPS` in `scripts/collision-hash.mjs`, kept out of the
`MAPS` beside it because `npm run parity`'s server half is a production build,
and reached through `npm run simulate:dev`.

No two maps share a module in any direction.

## Nine things that look global and are the map's

Everything below defaults to what the two valleys are, so a map that states
nothing is bit-identical to before any of them existed. Each was a genuine
global first and became an override when a map needed the other answer.

**`MapLayout.size` — how big the square is** (`CONFIG.map.size`, 240).
Coldharbour is 320; Harrowmead is 400, on 100 cells of 4 m. This was affordable because the extent was already an
ARGUMENT nearly everywhere: `GameMap.size` has always carried it, and `NavGrid`,
`ObstacleField`, the minimap and the deploy map have always been handed it. What
had to change is the handful of readers that took it from nothing — `TerrainField`
and `terrainSlab` (which now take their half-extent from the heightfield's own
`size * cell`, since the grid states it twice), the grass mask's extent,
`Ridge`'s outside-play assertion, the map editor's coordinate spinners (gone
since X5.3c), the terrain grade check (`viewer/validate.ts`), and
`buildSimWorld`. Three things a larger map owes:

- `terrain.size * terrain.cell` must equal it. Nothing checks; the floor simply
  samples against the wrong origin and comes back as garbage.
- The rim's four boundary boxes stay over 200 m — they are `size + 4` long, or
  `size + 2 * margin + 4` on a map with a `borderland`, so this holds for any
  map over ~196 — because **seven sites identify the boundary by
  `box.w > 200 || box.d > 200`** and know nothing else about it.
- The heightfield grows with the square rather than getting coarser, or the
  slope limit is measured over cells no author can control. Coldharbour is 80
  cells of 4 m against the valleys' 80 of 3.

**`EnvironmentSpec.fogEnd` — how far you can see.** `FOG_WALL` in
`config/fogWall.ts` used to be the answer and is now only the DEFAULT: a map's
`fogEnd` is pushed by `Game.installMap` into the two systems that gate on it —
`NetRoster` (where a rig stops being drawn) and `RagdollSystem` (where a corpse
is not worth tumbling). There were three until `BABYLON_EXIT.md` X2.5c C4: the
offline page's own `BattleView` was the first, and went when every body the
page draws became a wire body. The old dev warning that checked the two against each other is gone, because the
disagreement it reported is now the feature.

**What deliberately did NOT move with it** is the whole reason a clear map is a
layout problem as well as a palette one: `audio.maxDistance` is still 70 m and
`bots.perception.engageRange` still 55. So on Coldharbour you can see far
further than a bot will start shooting, and the map is laid out knowing it —
streets whose clear line is broken at chest height every few tens of metres.

The shadow window used to be on that list, and it is not any more: it is the
map's too (`EnvironmentSpec.lighting.shadowWindow`, below). Coldharbour kept a
high sun *because of* the fixed 110 m window, and when the map moved to a low
one the window had to move with it — which is the same argument `fogEnd` makes,
one term along.

**`EnvironmentSpec.bodyDrawDistance` — how far a BODY is worth drawing**,
defaulting to `fogEnd`, clamped to it, and resolved in exactly one place
(`bodyDrawDistanceOf`). It exists because the gates above were pinned to
the WEATHER, and on a map with no weather that is not a distance at all:
Coldharbour and Harrowmead both see past their own diagonals, so both of them
draw every rig on the map at every moment, and at 1500 m that is measurably the
largest thing in the frame — **65% of the active meshes with the roster in view,
and 2.6 ms of a 9.2 ms frame**. It is `ENGINE_UPGRADE.md` S8.

**Two things about it are the whole of its design.** The first is that both
gates are handed ONE number, resolved once by `installMap` — which is what keeps
the distance a rig stops being drawn (`NetRoster`'s) and the ragdoll gate
(`RagdollSystem.viewDistance`) the same distance by construction, the property
`config/fogWall.ts` was written to protect (the first was `bots.lodDisableDistance` until X2.5c C5 deleted
it). A corpse refused a tumble somewhere its own rig is still being drawn would
stand to attention until `death.hideTime`.

The second is that **`WorldCulling`'s reach deliberately did not move with it**,
and the asymmetry is the argument rather than an omission. Past `fogEnd` a
structure draws exactly `fogColor` in front of ground that draws exactly
`fogColor`, so dropping it cannot move a pixel — that is what makes the block
cull exact, and it is true of the fog and of nothing else. A BODY dropped early
is a soldier a player may never look straight at; a BLOCK dropped early is a
building that vanishes out of a skyline they are looking at. So the world's
answer to a map you cannot fog is still S8's first one — **fog it**, well inside
its own diagonal — and this field is only for the bodies standing in it.

**A map's `fogEnd` is a distance from the EYE and a LANDMARK is a fixed thing in
the world** — a fog wall chosen for the cull budget put Cinderhaven's volcano in
flat `fogColor` from everywhere anybody played, and the fix was to buy the fog
back and take the saving out of this row.

**`EnvironmentSpec.hullDrawDistance` — how far a HULL is worth drawing**
(`BABYLON_EXIT.md` X4.2d, `PERF_PLAN.md` A3), resolved in exactly one place
(`hullDrawDistanceOf`) and pushed by `installMap` to the cull and nothing
else (`WorldCulling.setHullDrawDistance`): past it no tank, truck or
helicopter is drawn, and over its last tenth one FADES out — the bodies'
screen door, measured from the eye to the hull's whole measure's centre and
ending AT the distance (`WorldCulling.hullFade`,
`CONFIG.graphics.culling.hullFade`), so a stated distance is a look call
rather than a pop. It is the cull's alone: neither the authority nor
`server/validate.ts` reads it, nothing a hull does in the round depends on
it, and a hull's shadow stays its collider box whatever it says.

**Its default is NO distance, not `fogEnd`, and that is the one way it is not
`bodyDrawDistance`.** A body defaults to the fog because the roster switches
it off there anyway; nothing ever cut a hull, so a default at the fog would
fade every far hull over the fog's last tenth — Sarab's 504-560 m is 74.5-100%
fog, Cinderhaven's 1,125-1,250 m 79.8-100% (the cel shader mixes in the SQUARE
of its linear ramp, `celSurface.ts`), neither of them all of it — and drop one
standing out of the SKY past it: a hull past `fogEnd` is drawn in pure
`fogColor`, which is still a silhouette against a sky whose horizon colour is
only required to sit close to the fog. A picture change on every armour map
that set nothing. So absent is `Infinity`, every hull drawn at any range as
before; a stated one is capped at `fogEnd` as a body's is, for the same fact
read the other way: past the fog what is left of a hull is that flat
silhouette, nothing a player can read, so a map that has chosen to cut hulls
at all ends the fade where the fog ends.

**A hull is a GUN as well as a picture, and that is what floors it.** A body
past `bodyDrawDistance` is past every bot's engagement range (55 m,
`bots.perception.engageRange`); a hull is not, because a PERSON can crew it,
and a hull faded out while its guns still reach the player looking for it is
an unseen shooter. The reaches, today: the tank's shell 340 m and its blast 7
m past where it stops (`vehicles.tank.gun`), the truck's station and the
helicopter's chin gun 210 m, the tank's cupola gun 190; the bots behind them
far shorter — a crew engages at 95 m and its gunner at 70 (`vehicles.crew`) —
and the launcher that hunts a hull shorter again (a rocket's ~157 m flight, a
bot's 75 m band). So a stated distance is RAISED to `hullDrawFloor()`, which
keeps a hull WHOLE wherever its fire can land on anybody looking for it: the
fire's reach from a muzzle (`HULL_REACH.fire`, 347 m), the viewer's eye from
the farthest point of what of him it can hit (`HULL_REACH.eye`, 22.4 m — a
helicopter's chase camera 2.4 m up and 14 m back, to the far corner of its
11.4 m hull) and a muzzle from its hull's measure centre (`hullFade.muzzle`,
8 m over the tank's measured 7.68 with its turret to the rear), end to end,
over the 0.9 of the distance the fade starts at — **~419.4 m**. **Two terms
follow the kinds by themselves and one is guarded**: the fire and the eye are
read off every kind's own numbers (`entities/vehicleKinds.ts`' `HULL_REACH`:
a gun's `range` and `blastRadius`, a chase camera's height and distance, the
hull's box), so a longer range, a bigger blast, a further camera or a fourth
kind moves the floor with no edit; the muzzle's offset is the DRAWING's — a
barrel's length, a turret's place — which no spec states, so it is a measured
number in the config, and a dev build sweeps every kind's muzzles and gunner's
sight through their whole traverse whenever the hull kits are built and throws
if one reaches past it (`vehicleModels.ts`' `checkMuzzleReach`). A longer
barrel or a fourth kind's gun owes that term a raise, and is told. It is a
CLAMP at the resolve, in every build, and a dev build says so on the console:
a fairness rule rather than a look, which no build may ship without, and a
stated number that is not the round's is one its author should see. **A map
whose fog closes inside the floor gets no distance at all**: no cut there is
both at or inside the fog and past the reach, and the floor is the fairness
rule — a cut at the fog would put the fade inside the reach it keeps whole. Of the four armour maps, Coldharbour (480),
Harrowmead (520), Sarab (560) and Cinderhaven (1,250) all leave room above the
floor.

**What a map stating it owes**: nothing a layout must agree with — no bake, no
parity, nothing the server holds — only the look call, which is the fade
landing on ground the player can see, and the floor above; and since it is a
LANDMARK's argument turned round (a hull is a thing in the world, the fade a
distance from the eye), the same caution `fogEnd` takes: a hull vanishing out
of a skyline is louder than a soldier thinning out of a street. **The look
call includes what a hull leaves BEHIND it** (`BABYLON_EXIT.md` X4.2d's
post-commit review, the project owner's decision): the rotor wash FOLLOWS the
fade — its dust and spray rings' rate and the water's ripple site scaled by
the hull's fade (`Game.fadeHulls` hands `RotorWash.update` each hull's), so
a helicopter faded out takes its downwash with it, what is already aloft
drifting out on its own life; but a hull's TRACERS (`CombatFx`, off the
muzzle) and a shell's BLAST and its dust are NOT faded and are accepted as
they are — a round and an impact are the fight, drawn wherever they land, so
a hull past its distance can still be seen firing by its streaks and its
hits. And the screen door's holes are INKED: the ink reads each hole's depth
step, so on a big viewport (3440x1440) a fading tank reads as a field of
small cross-hatched "x" marks rather than a smooth thinning — as a fading
body does at the same distance edge. **No shipped
map states one yet** (X4.2d): A3's measured +15.4% at 420 m on Cinderhaven was
Babylon's per-mesh cost, and what it buys under our renderer is a per-map
look call, taken after.

**`MapLayout.surfaces` — how deep the nav graph stacks** (`CONFIG.nav.maxSurfaces`,
3). See `docs/bots.md`: a map raises it only because it stacks FLOORS, and the
guarantee that a floor survives is the ORDER its builder declares colliders in,
not the number.

**`MapLayout.perTeam` — how many bodies a side** (`CONFIG.bots.perTeam`, 8).
Sarab and Cinderhaven are 24 and are the only maps that state one. It is a statement about
DENSITY, and it is the map's for exactly the reason `size` is: sixteen bodies is
a fight in every street of a 240 m village and one body per 51,000 m^2 of
Sarab's play square. `ENGINE_UPGRADE.md` S10 measured what that does to a
round — five of eleven headless rounds ran the full 45-minute cap with tickets
left on both sides, against 13-18 minutes on every shipped map, at a peak
contact of 5-7 of 16 bots against 10-14 on the levels — and the same harness at
24 a side runs the town in 14.6 minutes with 22 of 48 in contact at the peak and
only 17% of its ticks with nobody engaged.

**What it costs is RIGS, which is why it is BOUNDED and why the pool is rebuilt
rather than sized to the ceiling.** Until `BABYLON_EXIT.md` X4.1d a bot was
fourteen merged meshes, each in the frame's own active-mesh walk whether the
body was enabled or not (`WorldCulling` is explicit that a disabled mesh is
skipped CHEAPLY and not skipped), so a pool built to
`CONFIG.bots.maxPerTeam` (24) on every map put six hundred meshes nobody was
fighting into a village whose entire frame is under 2 ms. A body is no mesh
now — our renderer draws it as an instance of its side's kit — so what a body
costs a frame is the cull's read of its switch, and, while it is switched
on, its measure, its joint composes and its share of the rank draws, whose
vertex work is each rank's longest segment TIMES the bodies drawn. A surplus
body switched off is down to the read and its rig's memory, and the rule
stands: the pool is the round's roster, and nothing on the page is sized to
a ceiling no round on this map fields.
`BattleSystem.setRoster` therefore builds a new pool when the number MOVES, and
`NetRoster.setFielded` new rigs for it on the page when the count or the
viewer's side moved since the session's pool was built — which on a server's
session, living across rotations, is a map change. The page's own match is a
fresh session every round (`Game.openLocalRound` disposes the last through
`leaveMatch`), so offline every round builds its rigs anew, a same-map restart
included — once, at the map's own `perTeam`, which the session's constructor is
handed so `setFielded` finds nothing to rebuild, a known cost. That is the one place the "built once and never disposed" rule bends,
and it bends only at a round's build, where a loading card is already up;
inside a round it holds. Measured on the box this was
written on, Sarab is 15.2-15.7 ms a frame at 24 a side against 10.8 at 8, warm
and uncapped; every other map is untouched code and an untouched pool.

**Three things follow it and two deliberately do not.** The squads follow
(`CONFIG.bots.squadSize` of 4, so 24 a side is six squads rather than two, and
`ConquestSystem.planSquads` has never counted them), the one launcher a squad's
first body carries follows with them, and the scoreboard follows — a row per
pool slot either way, laid out two-up per side past `DEEP_ROSTER` so a
forty-eight-row board is not taller than the screen. The TICKETS do not
(`CONFIG.conquest.tickets`, 400 on every map), so three times the bodies is
roughly three times the death rate and a shorter round, which on Sarab is the
point rather than a side effect. And the NETPLAY roster does not: a match is
sixteen fixed slots on whatever map it rotates onto, `BattleSystem.setRoster` is
never called on the authority, and a slot index is still a bot index there. See
`docs/multiplayer.md`, and `server/simulate.ts` for the one tool that asks for
the map's number instead — it measures a round rather than serving one.

**`MapLayout.blockSize` — how big a merge block is** (`BLOCK_SIZE`, 48). The
side of the square the second merge pass collapses structures over, and it is a
statement about DRAW CALLS and CULL GRANULARITY alone. Every clause of the
argument for 48 is about a 240 m map with a 78 m fog wall: coarse enough that a
village collapses into a few dozen draws, fine enough that a block is never
half-visible for long. At 1500 m the same 48 m is a 32 x 32 grid — **1,024
blocks**, each one a mesh the frame walks and a cell `WorldCulling` files; 96 m
is 256 of them and 128 m is 144, bought with coarser culling and larger merged
buffers.

Two things key off a block and both follow a map's value for free, because they
read the KEY the merge wrote rather than a size: the reflection bake's
exclusion (`ReflectionSystem`'s `exclusionOf`, told to the cull as numbers) —
a glazing group and the wall it is glazed onto are the same building because
`PaneBlocks` and `BlockMerge` filed them under the same string — and
`WorldCulling`, whose cells are bounded by their MESHES rather than by the
block's nominal square. That is why `GameMap.blockSize` has only one job: to
let something that has to ask the question the merge asked ask it in the same
units.

**What does not follow it is the world layer's unit of LOCALITY**, and that is
deliberate rather than an oversight. `PhysicsWorld`'s static containers and
`GlassSystem`'s pane index are spelled with the same key and stay on the
constant: neither is an identity — nothing reads either one — and what they
want from a big map is the opposite of what the merge wants. Havok's
`HP_Shape_AddChild` is quadratic in a container's children, so a bucket that grew to 128 m would
hand back most of what S5b bought.

**`MapLayout.terrainBlock` — how big a floor patch is** (`BLOCK_SIZE`, 48,
**independently of `blockSize`**). The two used to be one number only because
`terrainPatches` was called with the constant, and they answer different
questions: this one is the heightfield's cell and the triangles in a patch,
that one is draw calls. So a map that widens its merge has said nothing about
its floor, and the floor stays where it is until the map moves it.

It owes a whole number of terrain cells and nothing checks — `terrainPatches`
takes `Math.round(terrainBlock / cell)` and cuts on grid lines, so a value that
is not a multiple simply cuts somewhere other than where it says. **Its one
caller is `buildValley`**; the map editor's brush was a second, which had to pass
the same map's value or a stroke re-tessellated meshes it never touched, until
`BABYLON_EXIT.md` X5.3c deleted it. The server's `terrainColliders` was another until
`BABYLON_EXIT.md` X2.3 took the authority's meshes away; line of sight over a
rise is `RayWorld`'s march over the field's own cells on both sides, which no
patch lattice reaches. The patch
key is a mesh NAME and has never lined up with the merge's seams, which is fine
and always was: a floor mesh carries no `metadata.block` at all.

**`EnvironmentSpec.lighting.shadowWindow` — how far its shadows reach**
(`CONFIG.graphics.shadows.frustumSize`, 110). Coldharbour is 200, and it was the
newest of these for the most direct reason: the map moved its sun.

**Greyfen states 140 for the same reason at a quarter the scale, and what raised
it was a CANOPY rather than a tower**: its fronds hang 10 m up, so dropping its
sun from 52 degrees to 28 moved their shadows from 8 m off each trunk to 19, and
the dapple stopping in a straight line at 55 m is what a 110 m window then draws
across the forest floor. The pair is the useful comparison — a 320 m city and a
tiny valley landing 60 m apart — because it says the number tracks the SHADOW's
length and not the map's size.

It lives on the ENVIRONMENT rather than on the layout, unlike the five above,
and that is the tell for what it is. The others are shape — how big, how deep,
how it is cut, what the floor does. This one is a consequence of `lighting.direction`, sitting
two fields above it, and `Game.installMap` pushes the two together. It also
means the viewer's work light inherits it for nothing, since that spreads
`...env.lighting`.

Shadow length is `h / tan(elevation)`, so Coldharbour's 40 m towers threw 25 m
at the 58-degree sun the map shipped with and throw 90 m at the 24 it has now.
The failure when the window is too small is that the shadows stop where the
window does: `shadowVisibility` is **fully lit** for any fragment outside the
depth map's UV *or* its depth volume. It is no longer a straight line — the
last `CONFIG.graphics.shadows.edgeFade` of the volume ramps the term back to
1.0 on all three axes, so what slides with the player is a gradient rather than
an edge — but a gradient in ground the player can see is still the wrong place
for the transition, so the window is still what a map has to size.

**Two things bound it, and which one binds is a function of the hour.** The
window is a square perpendicular to the light, so its footprint on the ground
stretches by `1/sin(elevation)` along the sun's own azimuth — and along that
axis it is `depthRange` that runs out first. At a low sun the along-sun reach
therefore comes for free and this number only buys the across-sun half; there is
no point raising it past where the depth volume clips, and widening `depthRange`
to chase it is not free: the bias is stated in metres now (`depthBias`), but the
map is half-float, so a deeper volume coarsens its rounding in metres and the
bias has to stay above that.

**That ceiling is now CHECKED rather than only written down here** — a DEV
warning in `ShadowSystem.setShadowWindow`, which is `ENGINE_UPGRADE.md` S8's
other half. It is arithmetic no author can see: the map raises the window
because it can see a hard line across the ground, and past the ceiling raising
it further moves that line not at all while costing texel density on every
frame. The check is a warning and never a clamp — a map may want the across-sun
reach knowing the along-sun one cannot follow — and **the shipped maps are
the evidence that the ceiling is the right one**: Harrowmead states 185 against
a 183.8 m ceiling and Coldharbour 200 against 194.9, both authored by eye to
within a couple of metres of a number neither file names. Sarab is the map that
answers it from the other direction: its sun is 52 degrees rather than 14 or 24,
so its tallest thing throws 21 m and 150 is enough on a map four times
Coldharbour's extent — the window is a function of the ELEVATION and not of how
big the map is.

What it costs is texel density — `window / mapSize`, so 5.4 cm at 110 and 9.8 cm
at 200. The four-tap kernel is measured in TEXELS and still cancels the
staircase, but the distance at which a shadow edge is sub-pixel roughly doubles.
`mapSize` stays global: it is the rung's (`CONFIG.graphics.shadowTiers`), and
4096 would be four times the fill on a pass that runs on most frames.

Three rules:

- A `MapDef` must be a **module constant**, never rebuilt per round, and anything
  resolving one — `readMap()` from `localStorage`, say — must return an entry **out
  of `MAPS`** rather than a copy. `applySky` keeps the sky that stands by comparing
  the environment by *identity*, so a spread-together `MapDef` fails that test open
  and stands the sky afresh on every round start: the same map's clouds jump back to
  their opening. Nothing throws.
- **`Game.mapDef` may only be written from the `menu` state** (`Game.setMap`
  enforces it). `startRound` reads it to apply the environment, stand the sky and
  build the map, then hands the result to battle, conquest, the flag markers and the
  minimap — a write at any other time leaves all four pointing into a `GameMap` that
  `installMap` has already disposed.
- A map's display name and its **flag count** are **passed to the UI, never written
  there** — through `Scoreboard.set`'s `map` field, `showRoundOver`, and
  `MenuState.flagCount`. The `<h1>GREYWATCH</h1>` on the title screen is the
  deliberate exception: that one is the game's name and no map's — it was the
  first map's too until the game was renamed, and the markup carrying it as a
  constant is what made that rename a change to the title screen alone. The
  tagline beside it is *not* — it states the flag count, and that is the chosen
  map's.

**Two globals are per-map overrides on `EnvironmentSpec`, each defaulting to its
`CONFIG` value** — so a map that says nothing gets exactly the shipped look. They
exist because each turned out to be a statement about Hollowmere rather than about
the game: `grade` (the map scales the paper grain pass; the PLAYER still decides whether it runs
at all, and its `shade` and `glow` are the hues of the map's shadow and of its sun —
`docs/rendering.md`), and `groundSpec` (the wet cobble sheen, which `config/graphics.ts` warns is tuned to the
key light's elevation), and `lighting.lampIntensity` (a shoulder lamp for the
player: the default is 0, no lamp, and a map that states one spends one of the sixteen
light slots on it).

**`groundSpec` is re-applied over the material cache, not folded into the cache
key**, and that is the whole reason it works. `getGlossy` keys on `\0gloss-<hex>`
and `getGroundTextured` on `\0ground-<key>-spec-bump`; neither includes the spec's
*values*, and `CelMaterialFactory` outlives a map — so the second map to ask for the
same colour silently gets the first map's material, uniforms and all. `setGroundSpec`
walks the cache the way `setEnvironment` already does. `getGroundTextured` also takes
the stored override rather than its caller's values, because materials are built
during `installMap`, which runs *after* `applyEnvironment`: a fresh material would
otherwise be born with the shipped night sheen and never revisited.

**What the floor is MADE of is a second per-map choice, and it owns no colour.**
`EnvironmentSpec.floorSurface` names a pattern out of `src/world/floorSurfaces.ts`
— `flat` (the default, and the plain cel colour the floor has always been), `dirt`,
`gravel`, `sand`, `turf` or `loam` — and every tone that pattern paints is *derived* from
`floorColor` by `ramp`, which quantizes the pattern's tone field onto a handful of
flat multiples of it. That is the rule holding the two apart: `floorColor` is
already what the untextured floor is, what `ridgeScreeColor` is asked to melt into
and what a grass field's roots are matched against, so a surface carrying a palette
of its own would be a second answer to one question and the two would drift the
first time a map was re-tinted. Switching a map's surface changes the grain of its
ground, never the colour of it. Three consequences:

- **The albedo cache key carries the colour and the bump's does not.** A surface's
  field is seeded per pattern and reads no colour, so one height map serves every
  tint of `dirt` — while two maps on `dirt` in different soils must be two albedo
  textures rather than whichever asked first, the same trap `setGroundSpec` exists
  to close. All three shipped maps are on `dirt` now (a dead valley's soil, a wet
  jungle's loam and a city's weathered paving), so this is a live case rather
  than a hypothetical: verified in one session, three distinct albedos and
  materials against one shared bump map. The field itself is memoized one deep, which is enough because
  `floorMaterial` asks for the albedo and the bump one line apart.
- **The floor material is deliberately MATTE and must stay that way.**
  `getGroundTextured` only registers a material for `setGroundSpec` to re-apply to
  when the caller asked for a spec at all, and that sheen is the wet *cobble* one —
  a road's weather. Asking for a spec here would put a wet-stone glint on soil on
  every map that states a `groundSpec`.
- **It is a MATERIAL, so it is the one thing on an `EnvironmentSpec` that
  `applyEnvironment` cannot push.** It is baked by `MapBuilder.buildValley`, which
  is why the viewer's `workLight.ts` refuses to touch `floorColor` alongside
  the two rim colours.

**A surface is a FIELD sampled per texel, and nothing in one may be bigger than
about a quarter of the tile.** Every pattern is a noise recipe — folded octaves
for crumb, cellular noise over a warped domain for anything made of pieces —
evaluated into a tone plane and a height plane that are painted out together, so
a crown always sits on the grain it belongs to. Two rules come out of the version
this replaced, which scattered a few hundred filled ellipses per tile:

- **No silhouettes.** At any tile scale that keeps the repeat invisible across an
  open valley, a painted disc lands at 10–30 cm — and the eye reads a circle that
  size as an object, so the floor came back as a heap of pancakes and the height
  map turned each one into a coin. Cell borders are irregular polygons and cover
  the plane, which is why they replaced it. This is what made `turf` unusable
  (half-metre pale scales) and it was never a tuning problem.
- **No landmarks.** A tile cannot carry variation at a scale larger than itself:
  paint a damp patch across it and the patch is what advertises the period. The
  slow change of soil across a valley is `graphics.groundVariation` instead — the
  same world-space drift the flat cel colours get, applied to the ground texture
  path in the cel shader (`wgsl/celSurface.ts`), where it has no period to find.
- **A height plane is a DEPTH, not only a slope.** The shader carves it —
  parallax and a hard self-shadow toward the key, at the surface's own
  `bumpScale` — so a recipe is judged by what it looks like CUT: the highest
  features sit near 1, nothing small stands proud of its surroundings (it drops
  a shadow speck), and nothing sinks to the bottom of the range unless it is
  meant to be a hole. `docs/rendering.md`, "A slope is not a depth", has the
  shader's half and what each recipe was before it.

**The finished visuals also carry BAKED AMBIENT OCCLUSION**, written after the
merge by `src/world/vertexShading.ts` from the collider boxes and the terrain.
It is a vertex attribute rather than anything the environment can push, so it
costs nothing per frame and everything at build time (measured: 128k vertices in
71 ms, against a ~570 ms build). Two consequences for this layer: geometry added
by a path that emits no `WorldBox` occludes nothing, which is the same blind spot
navigation has and the same reason. See `docs/rendering.md` for why the value lives in the colour
buffer's alpha.

**The same bake writes the SWAY WEIGHT**, and there are two rules this layer
owes it. A builder marks foliage with `marksSway` (`src/world/sway.ts`), and
**only geometry no collider stands in for may be marked** — a swaying surface
leaves its box behind, so `PROP_BODIES` is the list to check against first. And
the mark is part of the merge KEY, so a merged mesh is unanimously foliage or
unanimously not; a group that disagreed would be handed one layer's ramp for
both. Today it is a jungle palm's fronds and the liana veil hanging off them
(RIGGED, `frond`), a hedgerow ash's crown — its billows, its leaf and its
BOUGHS above the fork (RIGGED, `bough`) — a pine's needle tiers and a fern's
blades — never a trunk, never a RAMPED limb (which is the trunk's argument at
half the length: a long thin thing lying along the ramp is the one shape a
vertex ramp cannot bend honestly; the ash's boughs may move only because a rig
bends them from the fork), and never the collar a veil is hung from.
**A mesh marked with a rigged layer owes a RIG in its `uv`** (`swayRig`,
written before the merge) — the shader reads that buffer for those layers and
for nothing else, so a rigged part left on filler moves by whatever its filler
happens to say.
See `docs/rendering.md` for the ramp, the rig, why the trunk is left out and
what a swaying group gives up.

**The floor is a height field, not a flat plane.** A `Heightfield` feeds a
`TerrainField` (`src/world/TerrainField.ts`), the one place the ground's
height is decided. It used to be the literal `0`, asserted independently in
`MapBuilder.buildValley`, `NavGrid.rasterize`, `Player.probeGround`,
`ShadowSystem.groundYUnder` and `GrassSystem` — five hardcodings of the same
constant, which is why the floor could not be anything but level. The grid is 80x80
cells of 3 m, sampled bilinearly, written by the map's generator.

**The heights live in their own generated file** (`hollowmere/heights.ts`).
`layout.ts` is read as a layout — district commentary and one entry a line, its
generator's transcription of a design — and several thousand bare numbers would
drown it.
`heights.ts` is the opposite: pure generated data, rewritten wholesale, one grid row
per line so a diff shows which strips of the map moved.

**And it is no longer ON the layout, which is the one thing to know before
reaching for `layout.terrain` — there is no such field.** The layout used to
import its heights module and carry the result, which put every map's grid in
the main bundle to be parsed on boot whether or not it was ever played: 51 KB
for Harrowmead's 100 x 100, and ~700 KB for the 375 x 375 that a 1500 m map at
the same 4 m cell would need. It is `MapDef.heights` now, a lazy `import()`
beside `MapDef.collision` and for that field's reason, and everything that
needs the floor is HANDED one:

- `MapBuilder.build(layout, env, heights, opts)` takes it as an argument, and
  `Game.floor` is where the standing map's is put down — `installMap` is one
  synchronous turn and cannot contain a fetch, so the one async door into a
  build (`buildRound`) resolves it first.
- `loadSimWorld` (`server/world.ts`) awaits it beside the collision bake, and
  hands both to `buildSimWorld`.
- The built map's `map.terrain.field` IS that object (the map editor's terrain
  brush wrote through it until `BABYLON_EXIT.md` X5.3c; the viewer's
  `terrainGrade` reads it).
- The menu's schematic is handed `heightsOf(def)` and repaints when the floor
  lands, because it draws a row the moment the cursor reaches it and cannot
  wait for a fetch. A `null` floor draws as a level one.

What that gives up is the pair being checkable by the compiler: `size * cell`
must still equal the map's extent and nothing in the type system says so any
more, so `MapBuilder.build` asserts it in a DEV build. See ENGINE_UPGRADE.md
S7 for the measurement and `src/world/maps.ts` for the shape.

- **A `GrassRect` states how LUSH, never how many.** `density` is a share, 0..1,
  of the quality rung's field (`CONFIG.grass.tiers`), absent meaning 1; `height`
  multiplies the blade range (a mown lawn ~0.45, reeds ~1.3); `edge` is how many
  metres the field frays over where no rect carries it on, 0 being a clean cut. The
  field is drawn around the eye (`docs/rendering.md`), so a rect's AREA is no part
  of what it costs — a layout that finds itself thinning a field to afford it is
  reasoning about the old one. Overlapping rects add, capped at 1, and a rect over a
  water rect's surface grows a thin, tall REED BED there and no turf, which is how
  every map puts reeds round a shore. Under half density no turf is laid either, so
  scrub reads as blades on the map's own floor.
- **`Placement.y`, `ScatterSpec.y` and `GrassRect.y` are offsets above the local
  floor**, not absolute heights, so dressing rides the ground when it moves. Control
  points and spawns stay absolute — the generator puts their height on the nav surface.
  A `WaterRect` with no `y` floats `CONFIG.water.surfaceY` above **its own bed**,
  which makes a pool read as recessed: Hollowmere's bog bed is at -0.6 and its surface
  lands at -0.28, below the bank around it.
- **A `WaterRect` is an extent, not a shore, and only the terrain under it knows
  where the water actually ends.** Hollowmere's three rects are pools and their
  edges are roughly their banks; Greyfen's single rect is 600 m of flood over the
  whole FLOOR — the play square plus both margins of its borderland, so that the
  three river mouths keep running once the rim is gone — and 7.5% of it is wet,
  the rest being under ground that stands above it. `WaterSystem.bakeDepth` therefore bakes
  `surfaceY - terrain.surfaceAt(...)` across each rect into a one-byte-per-texel map
  (`CONFIG.water.depthTexels` per metre, capped) and the shader reads the waterline
  and the body colour out of that. Two consequences for an author: a rect may be
  drawn as large as is convenient, since the bed decides what is water; and
  **anything that reshapes the bed owes a water rebuild**, which `installMap` already
  does — the map dies with the terrain it was baked against.
- **…and it is not a shore for the EAR either, which is the one place a rect
  states what it is without stating where it is.** `WaterRect.sound` names an
  ambience (`"stream"` for water that runs, defaulting to `"shore"`), and
  `MapBuilder.waterAmbience` derives the waterline from the FLOOR exactly as
  `bakeDepth` derives the shoreline from it — same reason, one subsystem over.
  Three rules fall out of that and each was found by getting it wrong: FLOODED
  is asked of the whole rect list, or a pool on flat moor has no edge and a
  seam between two rects of one sea reads as one; nothing past the play square
  plus its borderland is a shore, because there is no floor out there to have
  an edge against; and **a BODY of water is a connected group of rects rather
  than a rect** — the partition above is how a sea is DRAWN and has nothing to
  do with how many things are in it, so touching rects that agree what they
  sound like are heard as one. `docs/audio.md` carries the measurements.
  **`sound` is the only optional field on a layout whose default is not
  "unaffected"**: absent means `shore`, because silent water is a bug rather
  than a neutral choice, and which of the two a body is cannot be read off its
  shape — Hollowmere's creek is 6.6 m wide and Sarab's wadi pools are 75 m of
  standing water.
- **A rect may be drawn as large as is convenient and its RECTS MAY NOT
  OVERLAP, and the second half is the reflection probe rather than the
  drawing.** Two coplanar planes at one height are a per-pixel tie whose winner
  changes as the camera moves — the road ranks' problem in a body of water —
  and, worse, `WaterSystem.bakeDepth` stands each rect's cube probe at the
  DEPTH-WEIGHTED CENTROID of its own wet cells. For a pool that is the middle
  of the pool and is exactly right. For an island in the middle of a square
  sea it is the middle of the ISLAND: a probe baked from inside a mountain, and
  every surface on the map mirroring the inside of a hill. Cinderhaven is where
  that was found and its layout carries the answer, which is a PARTITION of the
  whole square rather than a shape that hugs the water: four rects tiling
  2,000 m of ground as a pinwheel, each with a probe standing out over its own
  sea. **The second rule is the SEAM, and it is what picked the pinwheel over
  the frame-round-a-hole that came first.** Two rects sharing an edge are
  invisible in the geometry — the shoreline either side is drawn from a bed
  that is continuous across it — but they carry two DIFFERENT probes, so the
  mirror changes across the line. Over four hundred metres of open harbour with
  a lit town on one side that is a visible join in the water, and a frame round
  a hole would have put one straight down the middle of the bay. So the bay,
  its mouth and the whole eastern sea are ONE rect with one probe in the throat
  of the mouth, and the three carrying the open sea meet only out past the
  coast where both sides of every seam are empty water under the same sky. The
  generator PROVES the partition rather than leaving it to be read off the
  numbers: every wet vertex in exactly one rect, no two rects overlapping, and
  every probe site standing in water.
- **An island's HORIZON is water, and it is priced in QUADS rather than in
  ground.** Cinderhaven has no rim (`RidgeSpec.form: "none"`), so what closes it
  is a SECOND pinwheel round the first, running the sea to 2,300 m — `fogEnd`
  past the boundary colliders, which are the furthest anything can get — where
  the water is exactly `fogColor` and the sky above it is a horizon rather than
  a seam. It costs four quads and four bed textures and NO FLOOR: a rect is a
  single plane, the bed under it is a texture, and past `CONFIG.water.depthMax`
  (1.5 m) the body is opaque, so there is nothing to tessellate under an ocean
  and nothing to see if you did. The ground still stops at the `borderland`'s
  own margin. Two rules came out of it and both outlive this map. **The ring is
  not the inner rects made bigger**, because a bed map is
  `CONFIG.water.depthTexelsMax` (512) texels a side however large the rect is —
  widening a rect that carries a shoreline spends that coastline's own
  resolution on empty sea, and every rect but one here carries the island's.
  And **the floor's outer ring is what the ocean is drawn over**: `TerrainField`
  clamps every query outside the heightfield to its edge, so whatever stands on
  the last row of vertices runs outward for as far as anything is drawn out
  there. Two 60 m stretches of foreshore reached Cinderhaven's boundary at 0.9 m
  ABOVE the water, which was a 250 m spit while the sea stopped at the margin
  and a kilometre and a half of dead-straight sandbar once it did not. The
  generator pulls that last 48 m band under (`EDGE_BAND`/`EDGE_SEA`), deep
  enough that `borderRoll` cannot lift it back into the shallows — where it
  would grow foam and a shoal instead.
- **`NavGrid.link` is the slope limit.** It links neighbouring surfaces only within
  `stepHeight`, so at `cellSize` 1.5 a bank is walkable up to a gradient of 0.4
  (~22 deg) and severs itself above that — `MAX_WALKABLE_GRADE`. On a 3 m terrain cell
  that is a 1.2 m single-cell step. Nothing else enforces it: the brush reports the
  gradient under the cursor live, and `validate.ts` scans every grid edge.

The terrain mesh is one quad per cell, emitted per terrain block —
`MapLayout.terrainBlock`, 48 m unless the map says otherwise — with two fast paths
that keep a mostly-level map cheap: no heightfield at all is a single quad, and a
block whose vertices are all one height collapses to a quad too. Hollowmere is 25
blocks and **3,110 triangles**.

**A road is re-cut against that mesh.** One height sample at a placement's centre is
right for a cottage and wrong for a 130 m street, which used to float at one end and
bury itself at the other, so `terrainSlab` (in `TerrainField.ts`) tessellates the
slab to follow the ground. It is a builder reading `BuildCtx` and still returns
origin-local geometry, so the merge is unaffected. Two things make it work:

- **It samples `surfaceAt`, not `heightAt`.** The floor is *drawn* as flat triangles
  across a bilinear field and the two differ by up to a quarter of a cell's twist.
  Follow the smooth field and the road sinks under the mesh on every twisted cell.
- **Every face and skirt is CUT along the floor's own triangles** (`Drape`): the grid
  lines and each cell's diagonal. Each piece then lies in one plane of the ground and
  rides exactly its lift over it, at any angle and any step. **Never estimate it with
  the upper envelope** (`surfaceAt(x, z, true)`): that is safe from sinking and stands
  off the ground by up to the cell's whole twist, which beside Skarnvik's 6 m terrace
  walls was a corner of path 0.64 m in the air, with the snow seen under it, and 0.89 m
  on Cinderhaven. A sample per step without the cut fails the other way, the chord
  over a bank's crest running under it.

**ALL THREE CARRIAGEWAYS ARE WORLD-MAPPED TEXTURES, and until recently only the
street was.** A `RoadSurface` reaches exactly one place that turns it into a
material — `Build.groundMaterial`, shared by the flat `groundBox` and the
contoured `groundSurface` so a road's two halves cannot end up on two materials
and stop merging — and each of the three names an albedo, a height map matching
it texel for texel, a tile and a relief:

| surface | tile | relief | what the field is |
| --- | --- | --- | --- |
| `cobble` | 1.5 m | 0.1 | five authored stone tones, setts as warped Voronoi cells in a mortar groove. The one that is WET: it opts into the map's `groundSpec` |
| `dirt` | 3.5 m | 0.026 | a ladder over `DIRT`: hardpan under a fine dust, shallow worn hollows, stones pressed flush. Matte |
| `asphalt` | 3 m | 0.02 | a ladder over `ASPHALT`: aggregate coming through the binder, crazed in patches where it has stood longest. Matte |

Three of those rows are load-bearing beyond their own map.

- **A road may not share a tile size with a floor pattern** (2.5, 4, 4.5, 5
  and 5.5 m — `floorSurfaces.ts`). Every ground texture in the tree is sampled at
  `vPosW.xz`, so a track drawn with the floor's own field at the floor's own
  scale is in PHASE with the soil it crosses, grain for grain, and reads as a
  tint laid over the ground rather than as a surface laid on it. Hollowmere and
  Greyfen are the two maps where that is not a matter of taste: both state
  `floorSurface: "dirt"` and both have dirt lanes on them.
- **Only the street is glossy, and for blacktop that is a rule.** The spec
  `getGroundTextured` takes is the map's own `groundSpec` — the wet-*cobble*
  sheen — and Coldharbour's is tuned at 24 degrees of sun on the stated premise
  that it reaches 432 m² of civic path and none of the avenues. The term
  explodes as the key light drops, so a spec'd carriageway there is a sheet of
  white. Soil is not wet stone either.
- **What this cost is one field's generation, once, behind the loading card.**
  Measured on the Windows box over three consecutive builds per map:
  Coldharbour's `build:total` 993 → 1049 ms on the first build and 869/843 →
  855/821 on the two after it; Harrowmead 861 → 918, then 700/659 → 693/651. So
  ~56 ms per surface a map actually uses, paid on the first build of a page and
  never again — the field is memoised per pattern and the textures per material
  factory (one a session, as the scene they were keyed on until X6.1d was),
  exactly as the floor's are — plus ~2 MB of GPU per surface for the albedo and
  the height map. A map that lays no asphalt never builds the asphalt field.

**The lane markings are what is left that a texture cannot do.** Every one of
these is sampled in world XZ and therefore knows nothing about the slab it is
painting, while wheel polish, a kerb line and a centre line all run ALONG a
carriageway — so the broken white line is where a road states its direction, and
that is now the whole of its job. It used to be carrying the surface as well,
and the two places that showed were the two where it is absent: a dash is a box
laid on a plane, so the CONTOURED path has never had one, which made Sarab's
three 860 m avenues 34,000 m² of a single flat `#26272c`. Since the texture they
are unmarked roads instead of untextured ones. Coldharbour buys its markings by
stopping every avenue at ±150 m so all eight stay on the flat fast path.

**Where two roads CROSS, the SURFACE says which of them is the ground.** A junction
is two flat sheets at the same height in two different meshes — roads are merged one
per material, so a crossing of two dirt lanes is a single mesh and has always been
fine, and a dirt lane crossing a street is not. Coplanar is a tie, a tie is broken
per pixel, and which sheet won was decided by whichever mesh that frame's
front-to-back sort handed the renderer first: it changed as you walked round the
junction. `world/roads.ts` decides it once instead, off the surface —

| surface | rank | top face rides |
| --- | --- | --- |
| `dirt` — a scraped track | 0 | 10 mm above the floor |
| `cobble` — a laid street (the default) | 1 | 12 mm |
| `asphalt` — poured blacktop | 2 | 14 mm |

— which is the order the ground was actually built in, and therefore the order a
person reads a junction in. `roadTop` is the whole of the mechanism: `buildRoad` cuts
its slab to that height and the slab's thickness grows with it, so the underside
stays the same 7 cm into the ground and a lifted road cannot show daylight under its
own kerb on the first bank it crosses. **A rank shared between two surfaces is two
coplanar sheets again**, which is what the table exists to prevent.

**The ladder is two millimetres a rung, and it is squeezed from both sides.** From
below by what it has to beat, which is nothing at all: the tie between two crossing
roads is EXACT coplanarity, so any separation the depth buffer can resolve settles
it, and on `depth32float` that is tiny — measured on Sarab's asphalt/dirt crossings
from 30, 60, 150, 300 and 420 m, along both roads and from above, a **millimetre** is
clean at every range and **zero** is wrong at every range. Two is that with the
margin doubled. (The floor there is the depth FORMAT, which `main.ts`'s
`stencil: false` picks — see `plans/webgpu-ref/depth.mjs`.) From above by everything
else that lies on the ground, because a road is a sheet on top of the floor and
almost nothing else knows it is there. **Feet are not what is at risk** — a road
carries no collider, so a body has always stood on the floor with the slab over its
boot soles, and the player has no body mesh at all — but a bullet's DUST DISC is: it
is spawned on the floor the round actually hit and lifted `CONFIG.effects.discLift`,
**20 mm**, which is the tightest clearance anything keeps over a carriageway. A blob
shadow's 40 mm is the next one up. So the whole ladder fits inside the 10 mm every
road already stood proud by: the top of it is 14 mm, and nothing that cleared a road
before clears it by more than four millimetres less now.

**A LADDER IN MILLIMETRES SETTLES A CROSSING AND CANNOT SETTLE THE FLOOR, and
those are two different questions that look like one.** A crossing is decided
between two sheets at the same range, so a millimetre of separation is a
millimetre however far away the junction is. The FLOOR is not: `ROAD_TOP` is
10 mm of real geometry, and what the depth buffer can tell apart at 500 m is
tens of centimetres, so the lift that keeps a road off the ground under your
feet is spent long before the far end of a big map — by ~100 m against the
depth buffer's own step. Past that the slab and the
floor are the SAME depth, the tie is broken per pixel, and it is broken
differently on the next frame. **Measured on Sarab from 40 m up — a
helicopter's height, which is the vantage that made this a bug report, because
altitude is what puts half a kilometre of carriageway on screen at once: the
far half of a 900 m street was drawn as detached bands of asphalt lying on bare
sand**, 22.0% of the far window covered against the 35.7% the road actually
paves, and the banding crawled with every metre the aircraft flew. At eye level
it is invisible, which is why it survived four maps.

**`ROAD_DEPTH_UNITS` is the fix and it is stated in the units the problem is
in** — polygon offset, one unit being the depth buffer's own smallest
resolvable step at that fragment, exactly as `CelMaterialFactory`'s
`GLASS_DEPTH_UNITS` is. So it is a fraction of a millimetre in the street you
are standing in, where a road needs nothing, and metres at the fog wall, where
the buffer's step is that coarse; a fixed lift big enough to survive 560 m
would be half a metre of kerb underfoot. **-8 is a doubled margin on a measured
floor of four**: swept live, the far window's road coverage reads 22.0%
unbiased, 34.1% at -2 and 35.7% from -4, where it stops moving and is still
35.7% at -32; the band nearest the fog wall saturates at the same rung.

**It is carried by the BUILDER and not by the slab** (`Build`'s `depthUnits`,
which reaches `CelMaterialFactory.get` and `getGroundTextured` and is part of
their cache KEY — one hex at two biases is two materials, or a car's underbody
is lifted off the ground because a road minted its colour first). **And the
material carries it into OUR renderer**, which draws the road merge since
`BABYLON_EXIT.md` X3.5: a cel material's recipe keeps its `zOffsetUnits` as
`depthBias`, and `WorldBlocks` asks for the recipe's pipeline with it, so a
road is -8 in both renderers' draws and the ladder below holds in each
(`docs/rendering.md`, "Our renderer's frame"). That is what
keeps the road's own internal ladder intact: the lane markings are painted 2 cm
over their slab and move toward the eye WITH it, so that pair is settled by the
same geometry it always was, and what changes is only the road against the
floor. **What the bias costs is nothing, and that was measured against the tightest
clearance anything keeps over a carriageway.** The dust disc above is that
ceiling, and its margin over a road is 10 mm rather than 20 — a road has no
collider, so the round stops on the FLOOR and the disc is lifted from there.
Forty of them laid every 5 m down 200 m of Sarab's asphalt and diffed against
the same street with none: twelve are drawn, at identical screen positions,
with the bias and without it. **The RANKS above stay millimetres and that was
measured rather than assumed** — with both surfaces biased by the same number, a dirt/asphalt
crossing 400 m out renders bit-identically to one where the two are given
different offsets, so there is nothing for a per-rank unit to buy.

**And NO ROAD IS INKED, which is the other load-bearing half.** `addOutline` hangs a hull on a mesh expanded 5 cm along its own normals
and draws it a second time after the mesh with colour write off and depth write ON —
so a road's ink stands in the depth buffer 5 cm above its own carriageway, and
anything else at road height is behind a surface nobody can see. The lane markings
met that first and were given `noInk` for it; a road crossing a road is the same
fact, and it painted every mixed junction on Sarab and Harrowmead solid black. **No
lift fixes that one** — the shell rides with the slab it wraps, so raising the winner
raises its ink with it — which is why the fix is to take the ink off the road merge
(`MapBuilder`) rather than to buy clearance. What is given up is a 5 cm line where
the carriageway meets the verge: a road's outline never thinned (`updateOutlineScales`
measures to a bounding sphere the camera stands inside, so a map-spanning merge is
always at full width), and on Hollowmere's square the line is the difference between
two frames you have to flick between to tell apart.

**That hull is retired now, and with it the rule: a road is not inked and needs
no rule to stop it** — `CelInk` finds an edge where depth STEPS or BENDS, and
two coplanar sheets do neither.

**A prop sown on a road stands on the ROAD.** Everything the scatter pass places is
put down against the floor, and a carriageway is a sheet lying on top of that floor,
so `MapBuilder.scatterRegion` adds `roadTopAt` to a prop's base — the maximum top of
the carriageways covering the point, which at a junction is the one you would be
standing on. Without it a scrap of blown litter, twelve millimetres tall, is half
buried in the first street it lands in — which is a bug the ranks did not introduce
and this fixes. An authored PLACEMENT is deliberately not lifted: a wall straddling a
kerb is not standing on the road, and a parked car four millimetres deeper into the
blacktop is not worth a rule. That, and the dust disc above, is why the step is two
millimetres rather than the sixty that would let the ink stay.

**And a road is the one visual that REJECTS something, which is the one thing about
it that is not a picture.** It still carries no collider, still stops no round and no
body, and is still in no baked structure — but nothing ROOTED may be sown on a
carriageway, because a palm growing out of fourteen metres of asphalt is not cover a
bot can use or a round can stop on, it is a picture of a bug. `world/roads.ts` is the
whole of it: the FOOTPRINT is derived off the layout's own `road` placements (so the
extent is stated once and the builder's own width and length defaults are shared
with it) — `roadRects` for a rectangle, `roadNetwork`'s pieces for a path, below —
and `onRoad` is the test. There are two readers.
`MapBuilder.findSpot` refuses a spot for a prop whose `PropBody.rooted` is set,
padded by the prop's own **half-footprint** rather than by its placement clearance —
which is the difference between a tree that may lean its crown over a street and one
that may stand in it, and holding a palm's 2.6 m clearance off every kerb would leave
a bald verge down both sides of the road the grove is there to shade. The grass
mask (`world/grassMask.ts`) refuses a carriageway outright, sampled 2x2 inside each
texel so the verge feathers over half a metre rather than stepping: grass is rooted by
definition and has no table to say so in, and a blade against the kerb is the verge
rather than a bug.

**The line `rooted` draws is what a thing IS, not how big it is and not whether it
blocks** — a tree, a shrub, a fern, a toadstool. Everything else in `PROP_BODIES` is
something people PUT there (rubble, a barrel, a cone, a skip, a drifted boulder, a
headstone in a graveyard), and a street is exactly where half of those belong. That
is why this is a per-PROP fact and not a per-region flag: a belt of trees down one
side of a road wants holding off the carriageway and the litter region over the same
junction wants nothing of the sort, and neither should have to say so. A layout may
still dodge the roads by hand and Sarab's does — the rule keeps a region LEGAL, and
hand-dodging is what keeps it EVEN.

**What it cost, once**: a new rejection takes two more numbers out of the seeded
stream the whole build shares, so every scatter region authored after the first prop
turned away is redrawn. That is not avoidable and is not a reason to keep such a rule
in the layouts — it is a reason to re-bake (`npm run collision`) and re-check
(`npm run parity`) when one changes, since the staleness guard hashes the LAYOUT and
this is a change in the BUILDER.

**A structure whose COLLIDERS are cut closer to its drawing need not pay that**:
`Structure.claim` is a box the burial test reads and nothing else does, so the
scatter goes on being refused the ground the old box held. The crate stack states one.

**A ROAD MAY BE A PATH, and then where it stops is the NETWORK's decision
rather than the layout's** (`world/roadPaths.ts`). A `road` placement with
`params.path` states its CENTRELINE — points in the placement's own frame, so
the gizmo still moves it — instead of a `width` x `length` rectangle. What it
replaced is worth knowing, because both failures were visible from any rooftop
on Cinderhaven: a road that bends was a chain of rectangles overlapping by half a
width at each leg, so every bend was a notch on the outside and a doubled sheet
on the inside; and a road meeting another at anything but a right angle ran its
square end out past the far kerb, because a rectangle cannot stop along a line
that is not across it.

- **A corner is a circular arc tangent to both legs** (`bendPath`), taking up to
  half of each leg, capped by `radius` if the layout states one and by
  `ROAD_BEND_CUT` (2 m) — how far inside its point a bend may pass. Without the
  cut a thirteen-degree corner between Cinderhaven's 190 m coast-road legs
  passed 5.5 m inside its point, onto a barn placed against it; a shore traced
  every thirty metres passes half a metre inside at most and is untouched by it.
  An arc rather than a spline because its offset is another arc: the
  carriageway keeps its width all the way round, and the straights either side
  stay straight.
- **A junction is FOUND, never authored.** Three shapes: an end landing on
  another path's carriageway (within its own width short of or past the kerb,
  met at no shallower than 20°) is a T, cut on that road's centreline while the
  other runs through; ends landing within half their summed widths of each other
  are one meeting — a grid corner's two ends sit 0.7 of a width apart — cut at
  the point their centrelines agree on in least squares; and two paths crossing
  away from both ends are a crossing, and neither is cut.
- **Every junction is one PATCH** drawn as a fan from its centre. Between two
  neighbouring carriageways the kerb is a fillet of `ROAD_KERB` (half the
  narrower width) where they make an angle, a straight where they run on, and a
  round where the outside of a corner opens past a half turn; a fillet whose
  tangent would run further than `ROAD_KERB_REACH` (1.5 wider widths) along
  either road has its radius reduced, and a meeting too shallow for any is left
  overlapping. An arm that ends in a junction ends clear of any road running
  through it, or its cap would lie across that road.
- **The patch is paved in the THROUGH road's surface**, or the best arriving one
  where nothing runs through — a track leaving a street leaves from the street's
  apron — and rides `ROAD_JOIN_LIFT` (1 mm, half a rank) over a carriageway of
  its own surface, because the two are the same texture triangulated differently
  over the same ground and a tie between them is broken per pixel. The placement
  that owns that surface draws it (`BuildCtx.road`), so it is that road's PIECE.
- **Rectangles are untouched and are never an arm of anything.** A map with no
  path resolves to exactly the footprint it had, which is what keeps the seeded
  dressing on Hollowmere, Greyfen, Coldharbour, Harrowmead and Sarab
  bit-identical. A path ending inside a rectangle — a street arriving in a paved
  square — overlaps it as roads always have.
- **The footprint is pieces, not rectangles**: a quad per stretch between two
  cross-sections and a triangle per slice of patch, bucketed on a 16 m lattice
  because an island has thousands. A pad grows a piece MITRED, the shape the
  rectangle test has always grown by.
- **It is draped the way the slab is and for the same reasons**
  (`terrainRibbon`, `terrainFan`, through `Drape`), stepped at half a cell both
  ways — and not at all where `TerrainField.levelOver` says the ground under it
  is one height, which on an island whose towns stand on levelled benches is most
  junctions. No lane markings, the contoured slab's reason.
- **What it cost on Cinderhaven, measured**: the same two road draw calls (one
  per surface) it always had; 122k triangles of carriageway from 60 paths and 108
  junctions, against 72k from the 115 rectangles they replaced; the network
  resolves in 16 ms of the build; and a footprint query is a quarter of a
  microsecond.
- **A generator IMPORTS `bendPath` from `src/world/roadPaths.ts`** rather than
  keeping a copy, because it claims the ground a road will cover before anything
  else is placed and must claim the curve that will be drawn. Node 24 loads the
  module by type stripping, which puts two rules on `roadPaths.ts` and `roads.ts`
  (their headers): a value import names its `.ts`, and no syntax that must be
  compiled rather than erased. A new map's generator imports it the same way.
- **The generators SHARE what they used to copy**, through
  `scripts/lib/mapgen.mjs`: the seeded stream (over `src/world/rng.ts`'s
  `mulberry32`, which is loaded by type stripping too and carries the same two
  rules), the floor's noise and sampler, the claim and footprint checks, the
  layout's number and placement text, and the `--probe` and `--refusals`
  printers. A helper that reads a generator's state is a FACTORY over it, so a
  call site reads as it always did. What stays in a generator is its design
  and every helper whose difference is deliberate; a change to the lib owes a
  regeneration of every map that imports it, with no diff.
- **There is ONE footprint table** (`scripts/lib/footprints.mjs`): the ground
  each kit kind takes and which of its faces are ways in, read by every
  generator and by the map-layout skill's audit and plan. It was five copies
  and they had drifted — Coldharbour's townhouse claimed 0.4 m less frontage
  than the same house on Harrowmead. **A footprint is MEASURED off the builder
  and may not understate it**: what stands below head height, plus a
  building's eaves, and not a canopy a body stands under. **A row is the
  ENVELOPE of a seeded drawing** — rubble, billets, a ruined cart's wheel and
  the steps down to a falling floor are drawn off where the placement stands,
  so a row is measured over many seeds and grounds, not only the placements
  the layouts hold — and **LITTER is the one departure the other way**
  (`LITTER`): a loose piece of the thing lying beside it, a ruin's scattered
  stones or a cask's lost hoop, which may lie past the row by a stated
  allowance rather than push every neighbour off for a stone. `npm run
  kit:hash -- --feet` builds every placement of every kind and prints where the
  drawing reaches past its row, flagging past the row plus its allowance, so a
  builder rework owes that run, an edit to the table, and a re-seed of every
  map that places the kind — a footprint is half of every claim, so moving one
  moves layouts. **A boundary line is cut into runs by one helper**
  (`mapgen.mjs`'s `cutRun`), which insets each run by how far its kind's
  drawing stands past its ends — a wall's end piers — so a line stops where its
  free stretch does and two pieces stand half a metre apart: the gap the
  generators always meant, and once left between nominal ends with the piers
  standing in each other. **Which kinds a map
  door-checks is still the map's**: Harrowmead's field ruins pass `noDoor`
  where Hollowmere's burnt houses are held to their streets.

**A COBBLED STREET ENDS IN A KERB COURSE** (`layKerb` in `kit/terrain.ts`), and
it exists because the ground was given a depth. The setts are carved down into
the slab (`docs/rendering.md`, "A slope is not a depth") and the slab's edge is a
straight line the world-mapped texture knows nothing about, so the street
stopped by slicing every stone along it in half and the carving had no side: a
three-dimensional street that ended like a decal. A course of dressed stones laid
over the line hides the cut and stands `KERB_PROUD` (3.5 cm) over the road, so
the setts read as sunk between kerbs and the ink finds the edge by itself.

- **A kerb is laid wherever exactly ONE side of the edge is paved**, asked of
  `onRoad` on the network's footprint (`BuildCtx.roads`, handed to every road)
  either side of the line, sampled along it and bisected at every change. That
  single rule stops a kerb at a crossing, at a T, across a lane leaving the
  street, along a junction patch's mouth and against a rectangle abutting a path,
  without rectangles and paths knowing about each other — and it is why a
  cobbled edge against a dirt or asphalt road has no kerb at all.
- **Rectangles, strips and junction patches are all kerbed**: a rectangle's four
  edges, a strip's two sides plus a cap at each FREE end, a patch's ring
  segments that `RoadJoin.kerb` marks as open ground. A side runs half a kerb's
  width past a corner and a cap stops half a width short of it, and a kerb the
  network cut runs half a width on into the other street's kerb, so every corner
  is closed by one stone and not two.
- **Visual only, exactly like the road under it**: no collider, no `WorldBox`,
  nothing a ray, a body, the nav grid, the cover bake or the collision bake can
  see, so `npm run parity` does not move. It is on the ROAD merge (no shadow,
  never block-keyed), in three tones — three draw calls map-wide.
- **The course is OLD, and what age has done to it is bounded by what it is for**
  (`KERB_GONE`, `KERB_SNAPPED`, `KERB_CREEP`, `KERB_HEAVE`): a stone in fifty gone, one
  in seventeen snapped short, each end crept off the line and heaved by its own
  amount. The creep stays inside what covers the setts' cut edge and the heave under a
  boot's sole, an end stone is never one of the lost, and the mossed tone is no darker
  than the others — a darker one reads as a missing stone, and the course as a dashed
  line.
- **Written as vertex data, never as a box part per stone.** Cinderhaven lays
  ~7,900 stones (78k triangles); a `Build.box` per stone was a `Mesh` object each
  for the merge to throw away and cost that map's build ~250 ms, and writing the
  five visible faces straight into one buffer per tone brought it to ~110 ms.
  Lengths and tones are rolled off the stone's WORLD position, never
  `Math.random()`.

**AN ASPHALT OR A DIRT ROAD HAS NO KERB: IT CRUMBLES INTO THE GROUND**, and it is the
road's own shader that does it (`docs/rendering.md`, "The rim of a road"). What this
layer owes is where: `terrainSlab`, `terrainRibbon` and `terrainFan` write into `uv.x`
how far in from OPEN ground each vertex is, at most `ROAD_RIM` (1.2 m), and `openGround`
in `kit/terrain.ts` answers what is open by asking `onRoad` past the edge — the kerb's
own rule, so a road is whole across a crossing, at a T and along a junction's mouth, and
the rim runs out over one span beside each. **A road's `uv` is that distance and nothing
else**: its texture is sampled at `vPosW.xz`. A road over level ground is therefore a
slab of `terrainSlab`'s like any other, with a cut at each rim, and the function says
whether the ground was level, which is what the lane dashes ask. `terrace`,
`ramp`, `stairs`, `jetty` and `bridge` do not bend: they carry walkable box
colliders, and bending only their visuals would put the surface you see out of
agreement with the surface bullets spark off. The ones with a long run instead take
an **overrun** — `stairs` and the manor's service flight run on past their own feet
and let the buried treads go — because a placement height-samples once at its centre
and a flight's foot is half a run away from it.

**A RUN STEPS, and that is the other way a builder follows the ground.** `stoneWall`,
`fence` and `compoundWall` are 10–34 m long, and a centre sample left them buried at
one end and in the air at the other: measured before the change, 129 of
Cinderhaven's 163 field walls showed daylight under them, 22 by more than a metre and
the worst by 3.1 m, with Harrowmead's two worst at 2.2 and 1.5 m and 78 of Sarab's
362 compound walls clear by more than 15 cm. `groundRun` (`kit/core.ts`) cuts the
run into LEVEL SPANS instead, each an ordinary upright box standing its full height
on its own ground line with its footing sunk under the lowest drawn floor beneath it.
It steps rather than rakes because a `BoxSpec` pitches only about local X and a run
lies along it, so every span is a collider the ray queries, the nav graph and the
cover bake already understand, lined up with the drawing exactly, and cover heights
hold along the whole run. A masonry wall may step between piers; a fence steps only
at a post, adding posts rather than leaving a rail's end in the air. After it, no
footing on any shipped map is more than 2 cm off the floor and no step is taller than
0.4 m.

Two properties are load-bearing. **A level run is the geometry it always was, bit
for bit** — one span, ground and footing at zero, joints at the authored pitch — so
Greyfen, Coldharbour and the proving ground re-bake byte-identical. And **a LIFTED
placement never conforms**: `BuildCtx.floor` is the ground the origin was sampled at,
and a placement with an authored `y` over it (Hollowmere's graveyard fence on its
terrace) is standing on something the terrain does not describe. What it costs is
boxes, and only on slopes: +721 on Cinderhaven, +230 on Sarab and ~50 on Harrowmead.

**Every builder that declares a `BuildCtx` belongs in `CONFORMS_TO_TERRAIN`**
(`BuildingKit.ts`) — the road, the three runs and the `pylon`, whose span is drawn
to the ground under the next pole — because the map editor moved anything else by
translating its meshes, and a builder that read the floor was then drawn against the
floor it was dragged away from until the next full rebuild. (The editor is gone,
`BABYLON_EXIT.md` X5.3c; a builder still owes the list its name.)

**A walked surface more than `stepHeight` up needs something built to reach it, and
`stairs` is that piece.** Its run is `height / 0.35` and is derived rather than
authored, since a flight steeper than `MAX_WALKABLE_GRADE` severs its own links
without a symptom — the same trap `buildBoardwalk` refuses a `height` spinner over.
Butt the top of the run against the deck's edge: the joint is then two neighbouring
cells within a step, and nothing has to line up more precisely than that.

**The world is LEFT-handed, Babylon's default** (`scene.useRightHandedSystem`
was false), so a front face is *clockwise* seen from the front. Hand-built geometry
wound the right-handed way — the order you get working the cross product out on
paper — fails in the worst possible manner: the parts build, the shaders compile,
the console is clean, nav and the rays are unaffected (both read the heightfield,
not its triangles; Babylon's picking was two-sided), and the only symptom is that `computeNormals` derives downward normals,
so the floor is back-face culled and lit from below. The world looks like it has no
ground at all and every number you can check still reads correct. `assertFacesUp`
throws on it in dev builds; trust that over your own derivation.

The terrain is emitted **per terrain block** (`MapLayout.terrainBlock`, 48 m by
default and independent of the merge's), each block's own arrays kept as its
collider (`GameMap.terrainGeometry`, `PhysicsWorld`'s floor) — the one place a
collider shares a visual's vertices, since a heightfield has no box to stand in
for it, so `MapBuilder.collider()` is bypassed and `NavGrid` and `RayWorld` read
the field directly. (Each block's collider was an invisible clone MESH marked
`solid` until `BABYLON_EXIT.md` X5.3e; the block split was for a pick's
bounding-box rejection, which no ray makes now.)

**The floor is also the one collider in the world that says what it is made
of.** A ray that stops on it answers `"ground"` (`RayHit.surface`, off
`TerrainField` in `RayWorld`), which is what a round stopping there kicks up — a
dull brown dust disc and a lowpassed thud rather than the spark and tick a wall
gives — and every box `collider()` records answers `"hard"`. (It was
`metadata.surface` on the clone mesh while there was one.)

So a new map, a new building or a new prop owes nothing here at all — the
default is the common case, and the exception is the one collider that is
genuinely different. Splitting the boxes into stone, timber and metal later is
a field on `WorldBox` that `collider()` takes and `RayWorld` answers with, plus
a member of `ImpactKind`; nothing between the world layer and `CombatSystem`
moves, and nothing already built has to be revisited.

## The valley rim

The map's boundary is **four collider boxes and a landform, and they are two
separate things** — the clearest case of the visual/collider split in the tree.
`MapBuilder.buildValley` emits the four boxes (20 m tall, 244 m long, inner faces at
exactly ±120) and they are the only thing that stops anything leaving;
`src/world/Ridge.ts` draws an escarpment over them and stops nothing.

**That is one of two ways a map may be closed, and the other one is below** —
and NO shipped map takes this one any more, Coldharbour having been the last
and given it up for a coast. Everything in this section is still what a layout
stating no `borderland` gets, and the LANDFORM half of it is what five of the
six still draw.

**And the LANDFORM is separable from the boundary a third time**: `RidgeSpec.form:
"none"` builds no geometry at all, for a map that has already put something out
past its own boundary for the horizon to be made of. FOUR maps take it, and
they pay for it in different currencies — Cinderhaven in WATER, a `borderland`
of ground with 2,300 m of open sea drawn over and past it; Harrowmead in GROUND,
600 m of borderland and nothing over it at all; Hollowmere and Greyfen in 180 m
of the same ground, which is a quarter of Harrowmead's and buys the same thing
because those maps' fog stops at 78 m. **A fifth map makes the claim of SOME
bearings only** — see **A mouth** below, which is this same form scoped to an
arc. All three numbers are the same number: `fogEnd` beyond
the furthest point anything in the simulation can reach — which is why the
cheapest boundary in the tree is on the map with the tightest fog.
What a map owes before it may take that form is exactly the crest rule
three bullets down, paid in something other than rock: the sky is flat haze
below the horizon and for a few degrees over it, so
a boundary with nothing over it AND nothing beyond it is a dead band. The boxes are untouched by the form — they are what stops anything
leaving, and nothing here has ever drawn them. That split is
why seven sites — `NavGrid` (rasterize, severLinks, clearBlocked), `ObstacleField`,
`CoverMap`, `Minimap`, `DeployScreen` — identify the boundary with `box.w > 200 ||
box.d > 200` and know nothing about the rim. **Keep the boxes over 200 m and keep
the rim collider-free**, or that heuristic is the first casualty. The minimap and
deploy map still draw a clean square while the world shows a lumpy one; they are
schematics, and that is correct.

- **It is built OUTWARD from ±120 and never inward**, into space no player can
  occupy, so it costs zero playable area. `assertOutsidePlay` throws in dev.
- **Its basal band is vertical and flush with the collider plane.** Colliders have
  to line up with the surfaces they stand in for, and a face battered outward from the
  floor would put visible rock most of a metre in front of the box at chest height, so
  rounds would spark on air. `PLINTH_FLOOR` (1.8 m) clears the standing eye, the hit
  sphere's top and `CoverMap`'s hard-cover height; the noise and the passes ride above
  it, never through it. Measured flush to 0.000 m at 1.05/1.55/1.7 m on all four rims.
- **The crest is an ANGLE from the map centre, never a height.** The lowest few
  degrees of the sky are haze and nothing else (`docs/rendering.md`, "The sky"), so a
  crest under that exposes a band of sky
  with nothing in it. A tangent clamped at `MIN_SLOPE` makes that true by
  construction, and buys the corners bigger massifs than the sides for free. The rim
  measures 8.19° at its lowest (the two passes deliberately dipping) against
  `MIN_SLOPE`'s 7.5°.
- **A pass is a saddle, not a cutting.** `MIN_SLOPE` sits just above the sky's floor
  rather than at the rim's own height precisely so a pass has somewhere to drop to —
  at 0.17 the clamp swallowed the cut and the cols were invisible. Only the crest
  falls; the face is left alone, because pulling it in and raising the basal band
  turns a way out of the valley into a quarry.
- **Its own RNG stream.** `buildValley` runs *before* the scatter loop, so a single
  draw from `MapBuilder`'s shared stream would reroll every scatter region on the map
  — a visible change with nothing in the diff to point at it. Verify a rim change by
  fingerprinting `colliderBoxes`.

Shape lives on `MapLayout.ridge` (a `RidgeSpec`, all fields optional) and the
palette on `EnvironmentSpec` (`ridgeColor`/`ridgeScreeColor`). That split is not
tidiness: `applyEnvironment` writes uniforms and nothing else, which is what lets
the viewer's work light swap a spec per keypress with no rebuild, so a *shape*
living there would silently stop working. The rim is a **receiver only**
(`noShadowCaster`) — a 20–45 m crest throws 26–58 m of shadow at the moon's 38° and
the shadow window is a fixed 110 m square following the player, so a casting rim
would end its shadow in a hard line sliding across open ground as you walk.

## The other way to close a map: a borderland and a leash

**No shipped map has a wall around it any more.** The ground carries on past
the play square on all seven, and what stops a player leaving is a countdown
rather than a face of rock. It is declared by `MapLayout.borderland` — absent
on nothing now, Coldharbour having been the last to state nothing and being the
map that shows the field has a THIRD reason to be sized — and it is three
pieces, each answering a different part of the same question.

**Every map that states one sizes it by the HORIZON, and the leash is the FLOOR
under that rather than the answer**, which is worth knowing before setting
another. The leash's number is easy: ten seconds at a sprint is 69 m, so a
margin under that lets a player reach the boundary colliders, which is the
invisible wall this mechanism exists to avoid. Everything past 69 m is bought
for the EYE. Sarab's 300 m is what a 900 m square needs at 560 m of haze so the
town does not stand on a plate with sky under its edges; Harrowmead's 600 is the
whole of its rim, and buying that is what lets it state `RidgeSpec.form: "none"`
— see **When the borderland IS the landform** below. **Coldharbour's 180 is the
third reason and it is the opposite one**: that map DRAWS a landform, and a
landform closes a horizon at any distance, so its margin buys nothing but the
distance the hills are seen from. 300 was tried and the fog ate them — at
`fogEnd` 480 a crest 610 m from the middle of the map sits inside the last 4% of
its own colour — and 180 puts the toe six times further out than the escarpment
it replaced while keeping the crest inside the readable half of the haze. That
is a margin bounded at BOTH ends, which none of the others are. **Hollowmere's
180 is the
same purchase at the other end of the scale**, and it is the one that shows the
rule is about the FOG rather than about the map: a 240 m square with `fogEnd` 78
buys its whole horizon for less ground than Sarab spends, because what the
margin has to beat is `fogEnd` from the furthest eye and nothing else.

**Harrowmead's was 80 m and the rest of this section was written against it**,
which is worth knowing because the numbers that follow still read as if the
margin were a strip. It was the leash's number exactly, and it bought a
boundary a living player never finds and nothing else: at 80 m the far edge of
the floor stands well inside `fogEnd`, so the map needed a landform standing on
it, and it had one.

**The ground keeps going, and `TerrainField` is what makes that true.** A
`Borderland` states a `margin` (Harrowmead: 600 m, Sarab and Cinderhaven: 300
and 250, Hollowmere, Greyfen and Coldharbour: 180) and the field continues
past
the authored grid for that distance: `heightAt` returns the clamped edge plus a
closed-form roll (`borderRoll`) instead of the clamp alone, eased in over
`Borderland.ease` so the boundary has no crease and every reader inside
the play square gets the number it always got. That one change is the whole of
it, because every reader is already asking this object — the nav grid, the
grass, the roads, the rim's own toe, and the one that makes it load-bearing
rather than tidy, **`server/validate.ts`**, which decides whether a reported
position is standing on the floor. A borderland the field did not know about
would be ground the client draws, the player walks on and the authority rejects
them for standing on.

`terrainPatches` tessellates it with the floor, **on the same lattice extended**
— a lattice point inside the grid samples the authored vertex exactly, so the
borderland's inner ring shares the floor's outer ring vertex for vertex and no
T-junction can open along the boundary, which would be a hairline crack straight
through to the skybox running the whole way round the map. `latticeBands` cuts
its blocks so they break at 0 and at `size` and never straddle, or the two loops
would emit the same ground twice and z-fight. It carries the same clone collider
the floor does, so the borderland is real: you walk it, rounds spark on it and a
corpse lands on it. Neither `buildValley` nor `RayWorld` is told the margin
exists; the extent is the field's.

**The rim moves out with the boundary, and takes a second form.** The four boxes
stand at `±(size/2 + margin)` and `ridgeSegments` is handed `size + 2 * margin`,
so every invariant above is measured on that. They stay — a bound the simulation
can state is worth having even where nothing should reach it, since a body
outside every box has no floor, no nav cell and no answer to `validateMove` —
and growing them only grows them, so the `> 200 m` shape the seven sites read is
untouched. `RidgeSpec.form: "downs"` is the landform Sarab takes: no vertical
basal band, no
ledges, a rounded crest, and offsets that run ten times as far for the same rise,
so the face lies at ~23° where the escarpment's is near 60. **The band's absence
is the same rule rather than an exception to it** — it exists to be flush with a
collider plane a player can stand against, and on an open boundary there is
nothing within a margin's width to be flush with. A map taking this form without a
borderland would put a hillside where the wall was and spark rounds on air along
the whole perimeter. Harrowmead took it too, until its margin grew past
`fogEnd` and left it with nothing to draw.

**Four smaller things the form changes, and every one of them is what a big
smooth surface costs in a cel shader rather than a matter of taste.** They were
each a visible artefact first, and each is the same story: the escarpment gets
away with things because it is small, steep and deliberately ledged.

- **The tones split at ring 5 rather than ring 2.** `ridgeScreeColor` is the
  rim's foot, which on a cliff is a hem of talus and on a hillside rising over
  150 m of run is the whole lower pasture.
- **`assertFacesInward`'s threshold is the form's.** How far a face leans inward
  is the sine of its own pitch: a correct escarpment measures about -0.9 and a
  correct downs about -0.34, which trips a limit set for a cliff. The check still
  catches what it exists for, because an inverted winding flips the SIGN.
- **The slope noise is coarser** — a 4-lattice against the escarpment's 16.
  Cel materials quantise the sky fill by how up-facing a surface is, so a band's
  terminator lands somewhere on any face whose normal turns gradually; the
  escarpment's never does, because its ledges snap whole rings between bands and
  that banding IS its third tone. On a hillside the terminator lands mid-face,
  and then the finest octave of the noise — a ~9 m ripple, two stations —
  shows up under it as a row of square teeth a hundred metres long. The same
  amplitude at four times the wavelength reads as a contour instead. Its ledge
  wobble is zeroed for the same reason.
- **The corner fan is derived, not the literal 8.** The fan is a quarter cone,
  and eight panels is what makes the escarpment's corner smooth *because* its
  crest is 14.5 m out — 2.85 m of arc apiece, one station's worth. The downs put
  their crest 150 m out, where eight panels span 29 m each and the corner stops
  being faceted and becomes a FOLD, one hard vertical crease down a ninety-metre
  hill with one side lit and the other not. `cornerStations` runs that
  arithmetic forwards. It also makes `passWindow`'s station-space width wrong
  inside a fan, so author a pass on a SIDE.


### A mouth: `form: "none"` asked of one arc

**Coldharbour is closed by a landform on three bearings and by open sea on the
fourth, and `RidgeSpec.mouth` is how a boundary says that.** A mouth is a stretch
of boundary the rim is not drawn over at all, and it rests on the same claim the
whole-ring `none` does — that the map has already laid something out there
reaching past its own `fogEnd` — scoped to an arc instead of asserted of every
bearing at once. It was added for that map; nothing else states one.

**It is NOT a deep `RidgePass`, and could not be.** A pass cuts the crest's
ANGLE and the result is re-clamped against `MIN_SLOPE`, which is precisely what
makes a pass safe: it is always a saddle and can never open a hole in the sky.
A mouth's whole job is to open one. So it does not touch the angle at all —
`shrink` multiplies the crest height, the profile's REACH (`bulge`) and the
shoulder together, and where it reaches zero the column has collapsed onto its
own toe and every quad it would make is degenerate, which `RingAccum.quad`
already drops. Two details make that work rather than merely nearly work:

- **Rings 0 and 1 are shrunk even though they are never BULGED.** The band is
  excluded from `bulge` on purpose — on the escarpment it is the vertical face,
  and on the downs it keeps the shoulder's five metres the same five metres all
  the way round. But five metres of shoulder left standing after everything
  above it has gone is a strip of rock lying flat on the floor the whole length
  of the opening, so the band takes `shrink` where it does not take `bulge`.
- **A fully open station emits NO COLUMN and the strip breaks across it.** A
  degenerate fan would still push vertices into `assertFacesInward`'s front
  list with no triangle to give them a normal; skipping the column and skipping
  the quads either side of it is cheaper and says what is meant.

**The width is measured along the CREST's own curve, not along the boundary
square, and the corners are why.** The crest stands `crestOut` outboard, so the
curve it traces is the square offset outward — four sides and a quarter circle
at each corner — while a corner FAN is stations at one point with the normal
swept through them. On the downs that is a corner contributing 236 m of run
against the square's 4. Coldharbour's mouth is therefore
`680 + 2 * 150 * pi / 2 = 1151` for "the whole southern side and both southern
corners", which is a number nobody would have guessed from the plan.

**The `ease` is what draws a headland.** Over it the crest, the reach and the
shoulder come back up together, so a range grows out of the sea rather than
ending at a face; Coldharbour spends 300 m of curve on each end, which puts
full height 300 m up the side — the middle of the map — and leaves the highest
ground inland with the two ranges running down into the water either side of
the bay. Short, and the hills end in a cliff standing in the sea. The ramp is a
smoothstep rather than `passWindow`'s cosine for the reason the borderland eases
its own roll: this factor multiplies the height and the reach at once, so a C0
join puts a crease down the hillside exactly where anybody is looking at it.

### Rolling downs: `RidgeSpec.rolling`

**The downs alone are ONE swept profile**, so on a map that can see its rim
from everywhere they arrive as a single smooth bank with a level skyline — a
backdrop however it is painted. `RidgeSpec.rolling` turns that into country,
and it is Coldharbour's alone today: separate **summits** and saddles along the
crest (a periodic noise round the CREST's curve, so a corner fan is not a clump
of hills), **knolls** and hollows across the face (world-XZ noise weighted
`4f(1-f)` on the ring's height fraction, so neither the seam with the floor nor
the skyline moves), and **woods** sown on the slope. Absent, every rim is
bit-identical to what it was — every table it adds is filled from a stream of
its own seeded off the rim's, never from the rim's own stream and never from
`MapBuilder`'s — which was checked by hashing Sarab's rim vertices before and
after.

- **The summits are cut BEFORE `MIN_SLOPE`'s clamp**, as a pass is, so the
  deepest saddle is still a saddle against the sky and never a hole in it.
- **A rolling rim cuts its face four times finer (`ROLL_SPLIT`), and that is
  the cel shader's price rather than a nicety.** A face quad is one station
  wide (2.5 m) and one ring tall (~22 m), and a knoll TWISTS it — the slope
  along the ring differs between the quad's lower and upper edge — so its two
  flat-shaded triangles lean different ways and the face came out as a row of
  saw teeth, the same failure the downs' coarse slope noise exists to avoid.
  The twist per quad is the change in the knoll's weight between two rings, so
  splitting each span divides it. `refineProfile` keeps the band and the back
  toe unsplit, because both have special-cased heights.
- **The woods are the RIM's, not scatter.** They are built into the rim's own
  geometry (a `GeometryBuffer` per run), so they emit no collider, no `WorldBox`, nothing in the collision
  bake, and draw nothing from the map's seeded stream — nothing inside the play
  square can reroll because a tree on a hill moved. They are sown per QUAD and
  weighted by its plan area, never per station, or every corner fan (ninety-odd
  stations at one toe point) would be a forest. A stand mask cut at a threshold
  `woods` moves makes cover come as STANDS with pasture between them; the tops
  go bald, the foot thins into the plain, broadleaf holds the lower slope and
  conifer the upper. `shore` is the lowest height a tree may stand at, for a
  range running down into the sea.
- **They wear the near trees' paint** (`RIM_WOOD`, `props/palette.ts`): the
  pine's needles and bark, and the dark broadleaf — the ash's spring green came out as a
  field of bright diamonds under a low sun. They are surfaces of the world's
  record like the rock (`visuals`, in the end), so the
  vertex bake gives them the colour buffer the merged pines carry, which is
  what makes sharing the pines' cached materials safe. **Every tree has a
  trunk**: at 150 m a crown with nothing under it reads as hanging in the air
  before anything else about it reads at all.
- **A far tree is the near tree's OUTLINE.** It is 35 to 70 pixels tall, so what tells
  is the edge: a spruce is whorls of boughs whose rims run out to hanging tips and back
  (`whorl`), a broadleaf is separate clumps on a forked bole with sky between them
  (`clump`), each in two tones with the light one on top. A smooth cone and a single
  ball read as a different game from the trees on the plain. **A whorl is closed
  underneath**, the woods being looked UP at. Past `TREE_FULL` metres from the boundary a
  tree is drawn with fewer of either. How a tree is shaped is a hash of where it stands
  (`lay`) and never a draw from the sowing stream, so a shape can change and no tree move.
- **A map says when its broadleaves are maples** (`EnvironmentSpec.rimLeaf`,
  `RIM_MAPLE`): Kurenai's valley is red, and green balls on the hills behind it were a
  wood from somewhere else.
- **What it costs is DRAWS.** Five tones per run of woods, so the woods are cut
  into `WOOD_RUNS` (5) rather than the rim's ten. Measured on Coldharbour with
  the shipped profiler: at ten runs the woods were +0.13–0.19 ms of the tick
  from every vantage; at five, +0.04–0.10 ms and +8–12 draws (measured with four
  tones). Coldharbour's ~5,300 trees are about 405k vertices and Kurenai's ~4,200 about
  318k: 0.05 to 0.07 ms of `gpu.frame` at 3840x2160 over single balls and cones on
  Coldharbour, 0.01 on Kurenai, and ~40 ms of the map's build. They are receivers
  only (`noShadowCaster`), for the rim's own reason.

### When the borderland IS the landform

**A margin bought past `fogEnd` does not need a rim standing on it, because it
has become one.** Harrowmead states `RidgeSpec.form: "none"` and 600 m of
borderland, and the second is what pays for the first: the far edge of the floor
is further from any eye than the fog can see, so the ground arrives at the
horizon as flat `fogColor` and the sky's foot above it is that same
haze — there is no line to draw because there is no step to draw it at.
What used to stand there was a chalk hillside rising 58 to 88 m, four passes cut
in it where the stream and the two home-yard roads leave the vale, and a bowl
around a farming valley that a 400 m map did not want to be.

**The arithmetic is the same one `MIN_SLOPE` does for a crest, spent on distance
instead of height, and it is measured from the player rather than from the play
square.** The cel shader's fog is LINEAR between `fogStart` and `fogEnd`
(`wgsl/celSurface.ts`, `clamp((dist - start) / (end - start))`), so a surface reaches
exactly `fogColor` at `fogEnd` and not one metre before it. The furthest an eye
gets is the play boundary plus what the leash allows — 69 m at a sprint — so the
margin a map owes is `fogEnd + 69`, which on Harrowmead's `fogEnd` of 520 is 589,
rounded to **600**. Anywhere inside the play square the edge is further still,
and every bearing is covered at once because a borderland is a square ring and
not four strips. **Shrink it without putting a landform back and the line
returns**; the map still builds, it just has an edge again.

**It was measured rather than reasoned about, and the measurement is worth
keeping because the bound is not obvious.** Six eye-level vantages — the play
edge, the leash limit, mid-map, over a corner, from the orchard hill and looking
back in — shot at four margins and diffed on the ground region only, at 1600x900:

| margin | ground pixels differing from 600 m | what it looks like |
| --- | --- | --- |
| 80 (the old one) | 7,989 at the play edge, **75,270** at the leash limit | a dead-straight unfogged cut, the floor simply stopping |
| 300 | 0, 229, 651 on the three worst | edge hidden almost everywhere, still showing from the hill |
| 600 | — | no edge from any of them |
| 1200 | **0 on every vantage** | identical; more ground buys nothing |

So 600 is where it converges and 300 is not quite, and the sky-region diffs
(500–8,800 across all four) are cloud drift between runs rather than signal —
read the ground column only.

**What actually closes the horizon at eye level is the LAND, not the fog**, and
that is why the far half of this margin is never seen as shape. From 1.7 m up on
ground rolling a metre or two, the silhouette is a crest 150–300 m out, which is
a quarter fogged and reads as a hard line against the sky exactly as an open
field inside the map does. The fog's job here is not to hide the edge from the
eye — the ground already does that — it is to guarantee the edge STAYS hidden
when a terrain edit flattens a quarter or a player stands on the orchard hill.

**`Borderland.ease` exists because the ramp is measured against the PLAYER and
the margin is not.** `borderRoll` is scaled in over a distance so the boundary is
C1 rather than merely continuous, and that distance defaulted to a third of the
margin — 27 m at 80, which is well inside the strip a player is run out through,
so the country they cross rolls like the country they came from. A third of 600
is 200, four times as far as anyone alive can get: the same fraction would have
flattened the whole visible borderland into a radial smear of the map's own edge
and spent the shape on pasture past the fog. Harrowmead states 40 m. Absent, the
field is still `margin / 3` and every map that says nothing is bit-identical to
what it was.

**Hollowmere states 30 for the MIRROR of that reason, and between them the two
say what the field is actually measured against.** A third of its 180 m margin
is 60, which is INSIDE the leash's 69 — so by Harrowmead's own test the default
lands in the right place and the field need not be stated at all. What that test
does not cover is a map whose FOG is nearer than its leash: Hollowmere's
`fogEnd` is 78, so the borderland anybody ever sees is 78 m deep against a 69 m
strip they are run out through, and a 60 m ramp spends four fifths of everything
ever seen out there flattening it into a radial smear of the map's own edge. So
the number to beat is whichever of the leash and `fogEnd` is SHORTER, because
that is the borderland a player actually reads. At 2.6 and 30 m the roll's
steepest gradient is 0.10; measured over the whole ring on a 4 m lattice the
worst gradient the finished floor makes is 0.159, the extra coming from the
clamped edge profile where the creek and the bog trench leave the square.
The steepest gradient the roll can make is `(roll / 2) * (0.026 + 1.5 / ease)`,
which at 3.2 and 40 m is 0.10 against a `MAX_WALKABLE_GRADE` of 0.4 — a player
being run out of the map must never be stopped by the ground on the way.

**`roll` is normally chosen for SHAPE, and Greyfen is the map that shows it can
be BOUNDED instead — by water.** `TerrainField` continues the floor by clamping
its edge row outward, so a channel cut to the boundary extrudes out through the
margin carrying its own cross-section; then `borderRoll` is added on TOP of
that, swinging ±`roll`/2. So a margin with a river running out of it cannot
swell further than the river is deep, or the roll lifts the bed above the water
plane and the map draws a dry trench. Greyfen has three mouths and the
shallowest — the east branch — sits 0.82 m under its water. Measured along all
three centrelines out to the boundary: at the default 2.6 two of the three run
dry (the east branch 22 m out and for 63 m, which is inside the readable band),
at 1.6 the east branch is left with 2 cm, and at **1.2** the worst place on the
worst arm still holds 0.22 m. That map states 1.2 and loses nothing by it,
because its valley floor is flat — 4,906 of 6,561 vertices exactly 0, the whole
authored range -1.34 to +0.16 — so what closes its horizon was never going to
be a swell. **A borderland that carries a watercourse out owes this check**, and
the number it is checked against is the channel's depth below the water plane
rather than anything about the margin.

**What it costs is TERRAIN, and the lever that pays for it is `terrainBlock`.**
600 m of borderland on a 400 m square is 1,600 m of ground at a 4 m cell —
160,000 quads, against Sarab's 140,625 and Cinderhaven's 111,556, so it is the
biggest floor in the tree but not by a new order. The mesh COUNT is the part that
would have hurt, because `terrainPatches` cuts the borderland at four times the
floor's block and the floor carries no `metadata.block`, so every patch was a
`WorldCulling` candidate at every distance: at the default 48 this map's ground
is 193 meshes. (Since `BABYLON_EXIT.md` X3.5 our renderer draws the floor in
the main pass, so a patch is no candidate there — it is clusters in one cut,
one draw a recipe — and since X3.7b it is no mesh at all, in every pass; the
count was the map editor's build's alone, and that build is gone since X5.3c.)
Harrowmead states `terrainBlock: 96` and it is 57 — **fewer than the 97 it had
at 560 m square**, because the play floor's own share falls from 81
draws to 25. The trade is frustum granularity on the ground you fight over, which
on a 400 m map stating a `fogEnd` of 520 is very nearly nothing: the whole floor
is inside the view from the middle of the vale however it is cut.

### What stands on a borderland

**A margin with nothing on it is not "the country keeps going" — it is a plane
fading to `fogColor`, which reads as a backdrop.** Both maps that dress one
learned that the same way and neither found it in a screenshot of the boundary:
what tells an eye that ground RECEDES is stuff standing ON it at intervals, so
an unbroken floor reaching the horizon is a diorama on a table however far out
its edge is. Harrowmead put twenty-one regions and ~874 trees out there;
Hollowmere put sixteen and ~440; Greyfen puts thirty-nine and 718.

**Three rules are the same on both, and they are the ones a third map should
copy.** *Nothing blocks* — a blocking prop is a collider outside the nav grid,
geometry bots can neither see nor route around, and something to CATCH a player
sprinting home against a countdown; omitting `blocking` emits no collider, no
`WorldBox` and no row in the bake, so a whole borderland's dressing leaves the
baked collision set byte-identical. *It is APPENDED to the scatter array* — one
seeded stream serves the whole build in authored order, so a region spliced in
higher up rerolls every field below it. *And it is not a RING*: a continuous belt
round the map is the bowl the rim was removed for at one notch quieter, so each
side gets the country the village already has on it and the CORNERS get their
own regions, because a side is `size/2` from the middle and a corner is
`size/√2` — lay four sides as sides and the four diagonals are left with the far
tails of two of them.

**Two rules INVERT, and both invert on `fogEnd` rather than on anything about
the map.** The question is how far away the borderland is READ from, and that is
`fogEnd` and not the margin:

| | Harrowmead (`fogEnd` 520) | Hollowmere and Greyfen (`fogEnd` 78) |
| --- | --- | --- |
| read from | ~300 m, through half a fog | ~40 m, barely a quarter fogged |
| smallest prop worth sowing | a tree; a fern at 300 m is a sub-pixel draw call | anything; a 2.2 m boulder at 60 m is still 19 px of a 720p frame |
| bare collar past the square | 90 m, and it is a decision | none, and that is also a decision |

**The collar is the sharper of the two.** Harrowmead keeps 90 m of bare ground
because its hedges, walls, fences and ferns genuinely stop at the play square,
so the dressing thinning out is the first thing a player notices about leaving
— a cue the HUD cannot give — and because 90 m is past the leash's 69, so
nothing alive ever stands in a non-blocking wood. Hollowmere can have neither:
its own dead woods fill three corners to ±113 and its moor runs to z = -100, so
a bare ring there is a firebreak cut round a valley that does not have one; and
with a 78 m horizon a 90 m collar would put the entire block out of sight. So
it gives the collar up, and **what makes that safe is the PROP rather than the
distance**: this map's tree is a bare blighted trunk 0.7 m across with 4 cm
twigs on it, so there is nothing to hide behind, and the one genuinely opaque
prop out there — the boulders — is held past 25 m and is opaque BOTH ways in a
strip a bot cannot enter and a player has ten seconds in.

**A map giving up the collar owes that argument, and Greyfen is the one that
makes it with DENSITY instead of with its prop** — which is the general form,
because the thing a collar is actually buying is that nobody can be CONCEALED
out there. Greyfen cannot copy either of the others. It has no cue to protect
(its forest is sown to the play square on three sides, so a bare ring is a
firebreak cut round a jungle that has not got one) and its tree is not bare: a
1.0 m bole tapering to 0.42 over 11.2 m, so 0.91 m at eye height, with a
buttress flare wider again. What it spends instead is the spacing, and the
number it is spent against is the fog. A sightline's mean free path through
randomly placed trunks is `1 / (trees per m² × trunk width)`: that map's deep
forest runs 35 m² a tree, which is 38 m — half its fog wall, so a stand inside
the map is a screen and is meant to be — and its borderland stands run
110–173 m² in the near band a living player reaches, which is 121–190 m, and
216–240 past it. **A sightline out there reaches the fog before
it reaches a trunk.** The second half is what makes it safe rather than merely
true: the forest two metres back INSIDE the line stops rounds and the
borderland does not, so stepping out of the map to fight from it is a trade
DOWN. **A map giving up the collar owes one of those three arguments** — the
distance, the prop, or the density — and none of them is free.

**Which side the holes are on is MEASURED, not photographed, and that is the
third map's other contribution.** A screenshot finds the gap you happened to
point the camera at; a borderland's failure is the bearing nobody stood on. The
test is cheap and is a pure function of the layout: for every place a living
player can be — the play edge, 30 m out and the leash limit, every 20 m along
all four sides — sweep the OUTWARD half-horizon two degrees at a time and ask
what fraction of it finds a tree region inside `fogEnd`. Greyfen's first pass
was twenty-five regions and read **88.9% mean with a worst of 14%**, and the
worst was not a corner: it was the west side between z 60 and 120, which is
what one of the two home spawns looks out at. Thirty-nine regions read **97.7%
mean, 100% median, worst 75.6%**, and everything still under 80 is a river
mouth or the far end of the leash strip — openings on purpose. **That test is
also what says a corner wants TWO regions rather than one**: a stand far enough
out to close the diagonal is too far out to close the near half of it.

**What it costs is draw calls, and the ceiling is the region count and not the
prop count.** Each region merges to one or two meshes filed under one cull cell,
so `WorldCulling` drops the lot whenever the camera is more than `fogEnd` off
their bounds. Measured on Hollowmere across thirteen vantages, active meshes ran
+2 to +6 at the boundary and **−2 to −4 in the middle of the map**, because the
rim's own ten segments went with it: 52 → 50 looking north from the square, 11
→ 17 at the gatehouse, 2 → 7 at the leash limit. `scene.meshes` went 2,020 →
2,039.

**And what it costs BUILD time is the prop, which is the one budget that scales
with the tree rather than with the region.** Hollowmere's borderland is bare
trunks; Greyfen's tree is twenty-odd boxes of bole, buttress, plate and frond,
and 718 of them take that map's round build from 4.1 s to 7.0 s on the Windows
box, with `scene.meshes` 2,000 → 2,135. It is paid once, on the building card,
by a state that simulates nothing — but a map whose borderland prop is
expensive should know it is buying seconds there and not frames.

**And one artifact is only found by removing a rim, which is that the rim was
HIDING things.** Two of Hollowmere's dead trees sat at x ≈ -125, seven metres
outside the play square: `MapBuilder.insideCollider` tests the boundary's 2 m
plate and not a half-space, so a scatter region overhanging the square places
props PAST the boxes rather than being rejected by them, and with an escarpment
standing there they were buried in rock. They stand in open country now. The
same map's bog rect ran to exactly z = -120 and stopped, which is invisible
against a cliff and a straight waterline cut across 55 m of marsh without one.
Greyfen's was the same failure with a river in it: its one 250 m rect was
centred at (1.7, -6.0), so its north edge stood at z = 119 — a metre short of
the map, and short on the one side a channel runs out through. **A map losing
its rim should look for what the rim was standing in front of**, and all three
of those were found by reading the boundary rather than by playing it.

**What stops you leaving is `src/world/leash.ts`.** Cross the play square and a
countdown starts on the HUD (`CONFIG.map.leash.seconds`, 10); come back and it
clears outright rather than winding back, stay and it kills. It is a rule and not
a shape on purpose — the one thing an open boundary must never become is an
invisible wall, which is a rule pretending to be a shape and is worse than
either. **The leash is the FLOOR under the margin and not the whole of it**: a
sprint is 6.9 m/s, so ten seconds is 69 m, and any borderland under that lets a
player reach the boundary colliders, which is the invisible wall again. Above
that floor the margin is the EYE's, and every map that states one spends it
there — Harrowmead's 600 m leaves 531 m of slack it will never use as GROUND,
and Hollowmere's 180 leaves 111. **Hollowmere's floor is the death cam's as
well as the player's**, which is the one thing that arithmetic had not been
asked for before: the orbit stands 3.4 m further out than the body it frames
and a blast can throw that body further still, so 78 + 69 is 147 and the margin
is 180.

**The same class runs on both sides and only one of them is real.** The authority
holds one per `SimPlayer` and steps it in `SimCore` against the last
position that player reported; that verdict is what kills. The client holds one
for its own player and, in a match, draws it and nothing more — the ordinary
prediction split, since this is a pure function of movement, and it is why the
leash costs the wire nothing at all. Offline the CORE's is the one that kills,
exactly as the authority's does (`BABYLON_EXIT.md` X2.5a D3), and the page's
only draws. Bots are not leashed and must not be: they read `nav.steer()` and the
graph stops at the play square, so a bot cannot reach the borderland to be warned
about it.

**A seat in a FLYING hull does not stop it** (`docs/vehicles.md` — a ground
hull's crew are exempt, a flier's are not, pilot and gunner alike), **and the
kill puts the person on foot first.** A seat makes a body invulnerable — the
hull is the target — and the leash kills through `takeDamage`, which refuses
every blow while that holds; so a pilot who flew past the margin was told
"expired" every step and was never killed, offline or in a match, until the
core learned to give up the chair (`SimCore.seat(player, null)`, answered with
a `seat` event) before the blow. The hull is left as any abandoned machine is:
it never left the world, its crew did.

**Scatter placement is seeded** (`layout.seed`, via `src/world/rng.ts`). This is not
cosmetic: blocking scatter emits colliders, colliders feed `NavGrid` and
`ObstacleField`, so an unseeded scatter means the navigation graph differs between
page loads and a bot wedged on a boulder is only reproducible on some boots. Never
call `Math.random()` in world-building code. One stream serves the whole build, so
**inserting a region rerolls every region after it** — append rather than insert if
you want a readable diff.

**A scatter region is a disc or an oriented rectangle** (`ScatterCircle` /
`ScatterRect`, discriminated by which extents are present — `radius`, or
`width`/`depth` plus `rotY`). Both shapes draw the same two random numbers per
placement attempt, so the shipped map's dressing is bit-identical to what the
circle-only sampler produced. A region is filed under the map block its **centre**
falls in, so break a belt longer than the 78 m fog wall into a few rectangles.

**Regions OVERLAP, and that is the density control.** `findSpot`'s
minimum-separation test is per region — it rejects against the props *this*
region has already placed and against existing colliders, and knows nothing
about a second region standing over the same ground. So two regions over one
patch grow both their fields, which is how Greyfen's forest varies without a
second density number for the difference: a thicket is a disc of a few more
trees laid over the floor region it sits in. The cost is that overlapping
regions can put two props closer than either one's clearance allows — measured
on that forest, a nearest-neighbour median of 3.8 m with a floor of 1.45, where
one region alone could not go below 2.8. At tree scale that reads as a
multi-stemmed clump; at prop scale it would read as clipping.

**A count is a REQUEST, not a placement.** `findSpot` gives up after fourteen
attempts and the prop is dropped, silently, so a region authored near the
packing its clearance describes places fewer than it asks for. That is the
intended way to author a dense field: a count tuned so nothing is ever refused
is a count that stops short.

**A placement does not BUILD its prop: it wears one of its kind's VARIANTS**
(`world/scatterVariants.ts`, `BABYLON_EXIT.md` X3.4). Each kind is built
`CONFIG.scatter.variants` (16) times a build, off streams of its own seeded
from the layout's seed, the kind and the variant's number, and taken off the
placement it would have had: standing at the origin at scale 1 and yaw 0,
its root's own height and lean kept. A placement wears one by a HASH of where
it sits (its region and its index), never a draw, under its own spot, yaw
and scale. Before X3.4 every tree was a different shape (a tree builder seeds
a stream of its own from one shared draw), so Greyfen's forest was 7.3 M
vertices of unique geometry; our renderer draws scatter as instances, which
only pays when placements share a shape. Maple's four crown colours are
shared out four variants each (`CLASSES`), so no crown is left out of a map.

**What a builder takes from the shared stream is spent by a REPLAY, and the
replay is the rule a builder change has to keep.** The shared stream still
places everything: each prop's scale, its spot, its yaw and the next prop's
spot come off it. So a placement spends exactly what its builder would have
drawn from `rng`, without building it, through its kind's replay
(`props/sharedDraws.ts`; maple's `mapleSharedDraws` was the first). **A
builder that changes what it draws from `rng` owes its replay the same
change**, and `npm run kit:hash` builds every kind over its seeds and rungs
and fails if the two counts differ. What a builder draws from its own
streams (`sub`, a tree's `own`) moves only its variants, and is free. When
X3.4a landed, `npm run collision` rewrote no bake on any map: the placement
had not moved a box.

**Blocking scatter colliders are GROUPED BY LOCALITY, not one group per prop**
(`MapBuilder.clusterColliders`), and it began as the fence lesson at forest
scale. A `pickWithRay` cost per mesh before it cost per triangle — a predicate
call, a world-matrix inverse and a bounding test each — and the game used to
fire such rays every frame against every solid mesh on the map, so each group
was MERGED into one collider mesh. **None of them is a pick any longer** — they
are box queries through `RayWorld`, exactly as `Player.probeGround` became one
first — and **no collider is a mesh since `BABYLON_EXIT.md` X5.3e**: the groups
are data and nothing else, byte for byte the groups the meshes were merged
from. They stay because the grouping is baked into `MapCollision.boxGroups`,
so it is data both sides have to agree on — and since X2.1 it is what a body's
SWEEP breaks ties by (`RayWorld`'s rank: every box no group names, then each
group's — the order the client made its collider meshes in while it made
them). The `WorldBox` list keeps one entry per prop either way, which is why
nothing derived from geometry can tell. So every blocking prop on the map,
across all regions, is gathered into one group per 12 m square after the
scatter pass — Greyfen's 1,412 blocking props (before its re-lay; ~1,040 since)
came to ~180 — and **ONCE for the whole pass rather than per region**,
because the regions overlap and per-region grouping left the same square with
one group per region standing over it (~500 for the same props). The bucket
order and each bucket's order are the tie order, so they are not a tidiness
question: `merge:hash` holds `boxGroups` as data.

The boxes themselves stay in `colliderBoxes`, one per prop: the nav grid, the
cover bake, the obstacle field, the AO and the rays all still see individual
trunks; only the grouping's order reaches the game. The grouping is carried
to the server on `MapCollision.boxGroups` — see `docs/multiplayer.md`.

Builders assemble geometry **at the origin, unrotated**, and return three parallel
lists (`meshes`, `colliders`, `lights`) in local space; `MapBuilder` merges the
parts per colour and then transforms all three into place. Building at identity is
what makes the merge safe — the merge bakes each member's world matrix and returns
an identity-transform surface. **A scatter region obeys the same rule**, so a region
is moved and turned by its transform alone. A merge of *one* part is
the exception a merge cannot express — `mergeByMaterial` bakes those by hand
(`bakePartTransform`), and before it did, every colour used by a single part of a
rotated building (the tavern's sign, the smithy's forge glow, the boathouse lamp)
was translated into place without being rotated.

**A builder's geometry is not Babylon's, and its parts never reach the GPU.**
Everything `Build` makes — every box, cylinder and surface — and everything a
scatter prop makes is a `Part` (`src/world/parts.ts`): a `GeometryBuffer` of
typed arrays built through `src/geometry/` (`createBox`, `createCylinder`,
`computeNormals`, a merge and a transform — Babylon's generators copied
operation for operation, `scripts/geometry-check.mjs` proving every number),
with a name, a local transform, a material and its metadata, and no Babylon
object under it (BABYLON_EXIT.md X1.2). A builder that reaches for
`MeshBuilder` or `VertexData` is building outside the kit. A prop's
`.parent =` is how it says where a part goes in its parent's frame:
`flattenParts` composes it into the part's own transform at EMIT time — after
`MapBuilder` has placed the root — exactly as Babylon's `setParent(null)`
did, in its child order.

**And the merge is not Babylon's either** (BABYLON_EXIT.md X1.4). A placement's
or a prop's parts are ADMITTED in one place (`admitStructure`, `admitProp` in
`world/worldGeometry.ts`) as `WorldSurface`s, and both merge passes and the
glazing's run on those: `mergeParts` for two or more (`Mesh.MergeMeshes`'
arithmetic, `mergeTransformed`), `bakePartTransform` for one, the palette slot
written into the buffer's `uv2`, the metadata written on the part. The floor's
patches and the rim's runs are surfaces of the same record, minted first; the
vertex bake runs on the record after the last merge; and nothing touches the
device until `MapBuilder.bake`, where `worldRecords` (`parts.ts`) hands every
surface to our renderer at once (`BuildOptions.onSurface`, `BABYLON_EXIT.md`
X3.7b), which draws it in every pass or refuses it, failing the world, and
releases its arrays — making no mesh of any (X6.1g; until then a surface our
renderer did not take was made a Babylon mesh here, which on a shipped build
was the glazing until X4.6e).
What the map keeps of the record is `GameMap.world` — each surface's block,
piece ranges, bounds, material, metadata and counts — and never the arrays,
which the device holds. It used to
be the other way round: every plank was a Babylon mesh, uploaded the instant it
existed, read back out of the CPU copies by the merge and disposed — HALF the
build at 1500 m (161 seconds of a 186-second one), until `parts.ts` stopped
the upload and then stopped the mesh.

Three consequences a builder has to know. **A part's arrays are its own**: the
merge bakes a lone part's transform into its arrays IN PLACE, so two parts
sharing one array would both be moved by it, silently — DEV refuses a shared
buffer or array at admission. **A part with no material is dropped**: nothing
would draw it. And **the surfaces are handed over in BIRTH order**
(`WorldSurface.born`, minted at admission and at every merge of two or more,
inherited by a merge of one) — the order Babylon made their meshes in while
the merge ran on meshes, and so its candidate order, which our renderer takes
the glazing and the fires in. `npm run merge:hash` recorded that order per
mesh (`sceneRank`) while there were meshes. **The floor's collider arrays are
its patch's values** (`GameMap.terrainGeometry`, `PhysicsWorld`'s floor; a
mesh, the patch's collider clone, until `BABYLON_EXIT.md` X5.3e): taken in
`buildValley` (`plainGeometryOf`), in the types that clone held — a floor mesh
made of the patch shared them through a build's memo until X6.1g.

**A merged surface still knows which LAYOUT ITEM each span of it came from —
its PIECE ranges** (`WorldSurface.pieces`, kept on `GameMap.world`). A piece
is a layout item: one per placement, roads included, and one per scatter
region, numbered in that order, its id an index into `GameMap.world.pieces`
(an `ItemRef`, "which item"; the map editor's `EditorRef` until X5.3c renamed it). Admission files
every part as one range of its item's piece; `mergeSurfaces` (`merge.ts`)
carries the members' ranges into a merge by running vertex and index
offsets in member order — the order `mergeTransformed` concatenates in — and
folds a range into the one before it when both are one piece; a merge of one
keeps its member's. It is a wrapper around the merge, never inside it, so the
merge stays a verbatim copy of Babylon's. So after `BlockMerge` has made a
dozen buildings one mesh, which vertices and which triangles are each
building's is still written down. **Nothing reads it yet: it is what
DESTRUCTIBLE BUILDINGS need** — collapsing, hiding or re-uploading one
placement's span of a block, the way `GlassFx` already collapses a pane's
— and it costs a few numbers a surface. The floor and the rim carry none.
**Its extension point is a builder-declared SUB-piece** (a
`Part.metadata.piece`: this wall is its own piece of the cottage), which
admission would file under an id of its own with nothing downstream changing.
DEV checks every build (`assertPieces`): each surface's ranges are contiguous
and cover its vertices and indices exactly. `npm run merge:hash`
records the ranges per visual and the table under `lists`.

A **second merge pass** (`BlockMerge`) collapses neighbouring structures and scatter
fields into one surface per (map block, material) — the block's side is
`MapLayout.blockSize`, 48 m by default — Sarab states 96, Cinderhaven and Kurenai
120, Harrowmead 200. The village is ~230 structures, and without it the map alone
cost ~670 draws while the outline pass drew every mesh twice; with it, ~150, and
frustum culling still throws away most of the map because a block is well inside
the 78 m fog wall. The ink still traces each building, because `CelInk` finds
edges in the frame's depth rather than per mesh.

**There are FOUR vernaculars in the kit and each is a shape before it is a
palette**: `kit/buildings/` and `kit/structures/` are the wet northern
village, `kit/buildings/manor.ts` and the jungle props are Greyfen's, `kit/city/` is the
downtown, and `kit/desert/` is Sarab's. The last one exists for one geometric
reason and its header owns the argument: its ROOF is flat and WALKED, which
nothing else in the kit has, so a terrace of its houses is a second storey of
ground with a parapet for cover and a stair to reach it. It re-uses
`kit/city/`'s STAIR LANE unchanged for every building in it that is climbed.

**Four of that file's builders exist to ARGUE with the sentence above**, and
that is the pattern to copy when a vernacular's workhorse starts making a
quarter look like one building repeated. `windTower` puts 2.8 m of solid brick
in the middle of a roof deck, which is the only cover in the kit that is not on
the ground or on a roof's own edge; `caravanserai` CLOSES — one arched passage
through a rectangle, where every other enclosure here is a compound with a side
left open; `hammam` breaks the deck, with five domes standing on a walked roof;
and `granary` is not a building at all but five metres of solid mud that fits in
an alley. Each is one disagreement, and none is a re-skin.

**A building that stacks WALKED FLOORS is a different kind of thing from
everything else in the kit, and `kit/city/index.ts`'s header is its contract.**
Every other builder is one walked surface with a roof over it; an office with
three storeys and a stair between each pair runs into four limits at once, and
that header states all four. In summary, because a new multi-storey builder
anywhere will meet them: emit walked surfaces FIRST (see `docs/bots.md` on
arrival order); a flight is `rise / 0.35` long and the slab it climbs to may not
cover it, so put flights in a LANE at one edge and leave that lane out of the
slab above — alternating edges storey by storey so two voids never stack, and
keeping the head of the lane out of the void as a LANDING that runs from the top
tread to the elevation ahead of it, or the top tread is merely flush with the
slab beside it and walking off the stair the way you climbed it drops you a
storey (a landing of a fixed depth only moves that drop back by its own depth:
measured on Coldharbour, 4.5 m of open lane still stood in front of an office
landing over a 3.4 m fall); a walked slab needs real depth behind its top face
or its own outline shell paints it; and a mullion or a fin is a `strut`, never a
wall.

## Panes: the one thing in the world that is not static

`Build.pane` is the fourth box word, and the only one whose geometry leaves
`Structure.meshes`. A pane is drawn like a `box` and passes a round like a
`porous` `block`; a `breakable` one also keeps an identity through both merge
passes, so `GlassSystem` can take that sheet and no other out of the world at
runtime.

**Which sheets those are is a DESIGN question and it is answered before any
cost one: glass breaks where there is enterable space behind it.** A sheet hung
on something solid stops nothing — the round has always ended on the concrete —
so breaking it changes nothing you can play with, and it costs the building the
one thing an elevation was saying: a street-level shopfront that shatters into a
blank grey shaft is a building admitting it is a box. Coldharbour draws **2,418
sheets and twenty-four of them break**, all twenty-four SHOPFRONT bays — twelve
on the two offices and twelve on the eight shophouses. (It was 6,139 before the
towers got a podium: a curtain wall that starts at a base's coping rather than
at the kerb is two storeys of glazing a tower no longer draws, and the podium
glazing and the lobby front that replaced them are a fraction of that. It was
4,458 until a tower glazed a sheet per storey per side rather than per bay —
its drawn mullions and fins are what divide the glass now. The figure is the
merged glazing's own vertex count over the 24 a sheet carries — nothing keeps
the raw count after the merge. It was 2,550 until the shophouses' 132 sashes
were drawn in `CASEMENT` at the back of a reveal instead of as sheets.)
The curtain walls (4 cm off a solid shaft), the punched windows drawn on the
same shaft and the cars'
greenhouses (a cabin nobody gets into) stay whole. The
offices' upper window bands are the case one step further on: they are left
OPEN, because glass over a spandrel that already stops a body is worth neither
the pane nor the drawing.

Everything below follows from that split, and the sharpest consequence is that
**a sheet which is not `breakable` is geometry and nothing else**: no
`WorldPane`, no collider, no box in any sweep, no row in the collision bake,
no index on the wire. The city's glazing is drawn by the same code and known to
no other part of the game.

**The DRAW CALLS are the one cost every sheet pays, and the answer is that
glazing is merged and a pane is a vertex range rather than a mesh.** A mesh each
would be 4,458 meshes against ~150 for the whole map — and worse than the count
says, because glazing is alpha-blended and a transparent mesh is sorted and
drawn on its own rather than batched. Instead it merges per placement
(`MapBuilder.paneGroup`) and then again per map block (`PaneBlocks`, on the SAME
side as `BlockMerge` — see `MapLayout.blockSize`), which on
Coldharbour is **82 glazed placements into 114 meshes across 40 blocks** — both
passes group by MATERIAL, so a block glazed in more than one kind is more than
one mesh, and since `backed` glazing (below) is a material of its own that is
now the ordinary case rather than a hypothetical one. The count went 71 -> 114
when the towers got podium glazing and a see-through lobby front, and almost
all of that is the second reason rather than the first: a block holding both a
`backed` sheet and a clear one holds two meshes where it held one. A breakable pane's
positions are a known range in the result: breaking one collapses that range
onto its own first vertex, every triangle in it becomes degenerate and
rasterizes nothing, and the cost is one `updateVerticesData` on one small
buffer. Only the eight blocks that hold a breakable pane keep an updatable
position buffer at all; the other 32 are immutable for the life of the map.

That is what makes the glazing unit a free choice — a curtain wall's whole
appearance is the grid it is divided by, and the tower draws that grid as
members standing over one sheet a storey, so the unit is chosen for nothing
the renderer pays per frame.

What makes that collapse the whole of a break rather than the first half of one
is that a pane owns nothing else to take down with it: it carries no outline and
casts no shadow (below), so there is no second registration anywhere to revoke.
And `bakeVertexShading` writes the COLOUR buffer, so it is untouched by a later
position rewrite and the bake may still run last.

**A pane is CLEAR where there is anything to see, and a DRAWING of glass where
there is not.** `Build.pane` is the only builder call that reaches
`CelMaterialFactory.getGlass`, which composites a reflection of the sky over the
tint of whatever is behind the glass (see [`docs/rendering.md`](rendering.md) for
the shader) — and it comes in two, keyed on what actually stands behind the
sheet:

- **`backed`** takes the palette colour of a solid mass a hand behind the glass
  and is drawn OPAQUE. The backdrop is then known rather than sampled, the
  composite folds to one `mix` of two (exactly — see the rendering contract),
  and the sheet writes depth, so the mass behind it is rejected before it is
  ever shaded. This is most of a city: curtain walls on their shafts, punched
  windows drawn on the same shaft, a clerestory on brick.
  On Coldharbour it is 98% of the glazing triangles.
- **Everything else** is blended, and it is blended because something behind it
  is meant to be legible: the breakable shopfronts, and a car's greenhouse.

**`backed` is a claim about the WORLD, it is never inferred, and nothing throws
when it is wrong** — the geometry is legal either way and the failure is a flat
sheet where a room should be. The test is what a ROUND does: if one stops on
something solid within centimetres of the glass, so does the eye. It is also the
one thing here that is a per-CALL-SITE judgement rather than a property of the
builder, which is why every site that claims it sits next to the box it is
claiming (`skin`, `CITY_BRICK`, `ENAMEL`) rather than naming a colour of its own.

Three consequences belong here rather than in the rendering contract:

- **The merged pane meshes are marked `noInk` and `noShadowCaster`**, in the
  `paneBlocks.finish` loop in `MapBuilder.mergeBlocks`. Ink on a transparent mesh
  needs a stencil buffer this engine does not have and lands as a dark plate
  behind the pane; a clear sheet laying a hard shadow on the pavement is simply
  wrong. A window's frame is drawn by the mullion, the collar and the reveal.
  **Both flags stay on `backed` glazing too**, and the argument changes rather
  than lapsing: an opaque sheet could carry ink and cast a shadow, but the mass
  it hangs on is 4 cm behind it doing both already, so what it would add is a
  second outline on the same silhouette and a second shadow in the same place —
  paid on the map's largest surface.
- **It settles a fairness question that was open while glass was opaque.** A
  pane is `porous`, so `RayWorld.castRound` already lets a bot's line of sight through
  one — a shopfront the player could not see through was one the AI could see
  and shoot through. `CONFIG.graphics.glass.tint` is what keeps that honest, and
  it is why the number is judged from a pavement against a lit interior rather
  than picked for looks.

**A pane may RAKE, and a raked one may not break.** `Build.pane`'s `rotZ` tilts
a sheet out of vertical, and the case it exists for is a car's windscreen: a
cabin is a cabin because its glass leans, and upright it is a box on a box —
which is what `buildCar` was before it. The tilt lives on the MESH and
deliberately not on `PaneSpec`, because everything downstream of that spec
describes a sheet in a wall with six numbers and a yaw — the collider a
breakable pane spawns, the `WorldPane` the wire names it by, and
`GlassSystem`'s sweep, which tests a plane it assumes is upright. Any of the
three would stand a raked sheet silently back up, so the two options are
mutually exclusive and `Build.pane` throws on the pair in a dev build rather
than leaving it to be found. Glazing may lean; glass that BREAKS is a sheet in
a wall.

**The RAY TESTS are the cost only a breakable pane pays, and it pays them
because it has to.** A pane with a room behind it is the only thing in the way
while it stands, so it needs a collider that stops a body — which is why
`PaneSpec.breakable` spawns one rather than leaving it as a second decision. The
reason the flag has to stay rare is `MapBuilder.struts`'s header: 161 loose
collider boxes put ~17% on every ray in the game — the hitscan, sixteen bots'
LOS, the grenade, the death cam. (The ground probe was the worst of them when
that was measured and has since stopped being a ray; the ~17% is unchanged for
everything that still is one.) Six thousand pickable boxes is not a trade, it is
a regression. Twelve is nothing,
and the sweep that goes with them costs **~1 µs a shot** (twenty-four panes in
a handful of buckets; it was ~15 µs when every sheet on the map was a pane).

**The grouping is per PLACEMENT and that middle ground was the whole trick**
while each group was merged into one collider mesh. Merging every strut on the
map into one mesh would have been worse than leaving them loose: one bounding
box around every fence in the village, so the cheap early-out a pick got from
the bounds never fired. Per fence, a ray that crossed nothing was rejected by
the bounds and a ray that crossed one fence tested one fence; the same
reasoning set the 12 m square for scatter, one section down. **No strut is a
mesh since `BABYLON_EXIT.md` X5.3e** — `RayWorld` indexes every one on its own
— and the groups ride on as DATA (`rayGroups`, `MapCollision.rayGroups`),
unchanged, because the bake carries them.

*(History: this paragraph and the one before it were measured while every ray
picked meshes, and none does now — `src/world/RayWorld.ts` answers them all off
the collider boxes — so the per-mesh pick price they argue is no longer what a
ray costs.)* **What the enterable buildings cost is colliders, and that is the budget to
check before adding another.** A pick costs per MESH, so the whole solid set is
on the bill for every ray in the game; a tower is 3 boxes and an enterable
building is 35–50. Coldharbour's eight shophouses and two depots took it from
**425 solid meshes to 783**, measured A/B in one session at **+95% on every
ray** — the ground probe 91 → 180 µs and a 120 m shot 93 → 180 µs over a
196-ray spray, headless, so read the ratio and not the absolute. The ceiling that buys is Hollowmere's **863**, which is what
ships — so this made the cheap map
dearer without moving the game's worst case. Check that number rather than the
building count.

**A pane that DOES break is sized like the thing that breaks, and the
elevation's own framing is what says how big that is.** `kit/city/` cuts the
shopfront into the bays its piers already divide it into: a break then reads as
one panel out of its frame with the piers either side still standing, where a
single sheet would take the whole frontage on one round. The second reason is
the shards: `DebrisSystem` cuts a burst of twelve pieces from the pane's own
face, along the cracks a round would put in it, so a pane much past ~20 m² is
one the pattern can only cover a patch of. Measured over Coldharbour's
twenty-four, the bays run **7.8–12.5 m²** — the offices' 11.5 and 12.5, the
shophouses' 7.8 and 11.6, the latter cut into one bay or two by the unit's own
width — which a pattern cut at about a metre accounts for. The tower's bays are cut to the same rhythm for the look alone — nothing
holds a range into them and nothing ever will.

**Breaking a pane is four writes and nothing deferred, and they are split
between the simulation and its picture** (`BABYLON_EXIT.md` X2.2 C4). The
visual range collapses — `GlassFx`, off `GlassSystem.onBroken`; the rest is
`GlassSystem`'s. **The collider is ONE write**: `RayWorld.remove` takes the box
out of both questions every ray asks and out of every body's sweep (a sweep
gathers through `RayWorld.bodyNear`, off the same body bit) — the collider MESH
whose `metadata.solid` and `checkCollisions` were cleared beside it went at
X5.3e, read by nothing since the map editor's pick (X5.3c);
`ObstacleField.remove` takes it out of the sub-cell push-out the bots and the
server's move validator both read; and `NavGrid.openBox` relinks the ground it
was severing, floods walkability into whatever that opened, and relaxes the
flow fields over the result. All of that is local and cheap. The authority runs
the simulation's half alone: it builds no `GlassFx` and draws no glazing.

**The flow fields used to be deferred, and the deferral was the wrong axis.** A
field is a breadth-first sweep over every walkable surface, so `GlassSystem`
marked all seven dirty on a break and rebuilt ONE PER FRAME — which spreads a
cost without reducing it, and at 1500 m one of those units is already five times
the frame budget. **Measured on Cinderhaven: 1.02 M surfaces, ~30 ms a field, so
one broken pane was seven consecutive frames of 33–44 ms** on a map whose median
frame is 7. It was invisible on a village and it grew with the map's area.

**What a break owes is a RELAXATION and not a sweep**, and monotonicity is what
makes that exact rather than approximate: the graph only ever gains links, so no
step count can rise, every field already holds correct upper bounds, and
`NavGrid.relaxFields` walks out from the ground the break touched until nothing
improves. Its cost is what the pane opened rather than what the map is — the
break lands inside `openBox`, in the frame it happened, and there is nothing
left for a caller to drain. Proved against a full re-sweep over all six maps and
600 randomly opened boxes: **0 of 20.2 M step counts differ**, the sealed-room
case (`opened > 0`) included.

Measured end to end on Cinderhaven, real adapter, warm, all four panes broken
on one frame:

| | before | after |
| --- | --- | --- |
| worst frame in the 120 after the break | **61.6 ms** | **9.2 ms** |
| the seven frames after it | 47.8, 47, 51.7, 47.6, 61.6, 48.5, 49.4 | 9.2, 8.3, 7.9, 7.9, 7.6, 8.1, 7.8 |
| median frame over the window | 8.2 | 7.2 |

**Every CLEARED pane comes out of the list `openBox` re-severs against, not
merely the one being broken** — and that is a correctness rule, not a saving.
`colliderBoxes` is the bake's order and nothing is ever spliced out of it, so a
pane broken earlier is still in the array; filtering only the current box let
`severLinks` put the EARLIER window's wall back into the graph whenever two
panes stood within a cell rectangle of each other, which two bays in one frontage
routinely are. It was silent, because the fields were swept from scratch
afterwards and agreed exactly with a graph that had quietly re-closed a window
the player had shot out. Measured on Coldharbour's twenty-four: **53,461 step
counts across the seven fields were describing a wall that was no longer there.**

Two contracts say the map never changes and both now say it changes in exactly
this one way: `ObstacleField`'s header, and `MapBuilder.derive`'s note beside the
nav bake. Neither may grow at runtime and nothing may be added back.

Layout gotchas that have already cost time:

- **A blocking scatter prop's collider comes from `PROP_BODIES`, not from its
  `clearance`.** Clearance is a placement rule and generous on purpose; sizing the box
  from it gave every prop a square collider inflated by its own spacing margin — a
  0.24 m headstone stopped rounds through 1.2 m of air and a dead tree ate a 1.74 m
  corridor around a 0.7 m trunk. The box is oriented with the prop, which is the only
  thing that makes a fallen log or a headstone meaningful. Keep the numbers measured
  against `world/props/`: too small costs a round clipping a silhouette, too large
  costs shots that visibly should have landed. Note `CreatePolyhedron`'s `size` is not a
  radius — `size: 0.8` is a 2.26 m boulder, the only prop sized *up*.
- A collider's top face must stay within `CONFIG.nav.stepHeight` (0.6) of the ground
  beside it, or the nav flood fill never reaches it and bots treat it as a wall. The
  boathouse and jetty decks both failed this at 0.62–0.73 m.
- A control point's `pos` must not be inside a collider, or `surfaceAt` returns -1
  there — the flag cannot be captured and `buildField` sinks its flow field's goal
  into a cell nothing can reach. Flag C was originally centred on the well, which is
  a PLACEMENT and still entirely the author's to get right. **A blocking SCATTER
  region used to reach a flag the same way and is no longer able to**: `MapBuilder`
  keeps a list of discs — every control point at 3.5 m and every spawn at 3 m — and
  `findSpot` refuses a blocking prop that lands in one. It used to be an authoring
  rule (size and place a region so its own radius plus the prop's half-length clears
  the nearest flag), and that rule works while a region is five headstones beside a
  district. It does not survive a map whose forest covers the valley on purpose:
  the odds of a trunk landing on a given point are just the density times the
  footprint, which at Greyfen's is about one flag in seven. A spawn is the same
  failure one step quieter — nothing reports it, and a player deploys inside a tree.
  Non-blocking props (ferns, brambles) are exempt and may sit straight over a
  capture point.
- **Adding a placement rerolls every scatter region on the map.** `findSpot` draws
  from the shared stream once per *attempt*, accepted or rejected, and placements
  build before scatter — so a new building anywhere moves every belt and every
  dressing field, which is how the flag-A log above appeared from a change that
  never mentioned it. Re-walk the flags after touching either array.
- Ramps need `rotX` on the **collider**, not just the visual box, or the player
  walks into an invisible flat slab.
- A run of fence or dry-stone wall must be split wherever a road, ramp or gate
  crosses it. The nav graph honours thin walls (`severLinks`), so an unbroken run
  genuinely routes bots the long way round — or seals a plot outright. Enclosures like
  the burying ground need a gap of a couple of cells, and corners left open help more
  than a wider gate.
- **A fence is described twice — once for bodies, once for rounds — and both
  halves are load-bearing.** Its coarse box is `porous`: a body walks into it,
  stands on it and is routed around it, while nothing is ever stopped by the
  1.4 m of air the box also covers. Its posts and rails are `strut`s: a round,
  a sightline, a grenade and a blast fragment stop on the timber and nowhere
  else (see the collider section of `CLAUDE.md`). So a fence line is a
  *movement* decision when you author one — it costs a bot the walk around, and
  `CoverMap` bakes no cover from it, because a 0.18 m post is not something a
  body hides behind. Reach for the dry-stone wall when a run is meant to break
  a sightline, and expect open ground to stay a shooting gallery until
  something opaque stands in it.

## The ground probe reads boxes, and the differential it rested on

`Player.probeGround` reads the `WorldBox` list through `ObstacleField.groundAt`
rather than casting a ray (`CLAUDE.md`, the collider section). The differential
below is what the switch rested on, kept so nobody re-runs it from scratch.

**That probe is a POINT and a body is not, so a body can come to REST inside a
collider — and no sweep gets it out again.** Gravity is added to `y` and never
swept, so a body coming down beside a 0.16 m guard rail arrives in the timber,
and the sweep (Babylon's `moveWithCollisions`, ported) from an embedded start
is an EJECTION rather than a sweep: measured in a round, a body standing in a rail left it at a seventh of
walking pace and pressing AWAY from the rail moved it the other way. That is why
every body owes a push-out through `ObstacleField.resolve` (`CLAUDE.md`, the
collider section). The authority agrees by construction: `server/validate.ts`
runs the same query and calls a position deeper than `nav.bodyRadius` a noclip,
so a body welded in a prop is one being corrected back into it every input
tick.

**A head going UP is stopped, and never pushed out** (`Player.riseUnder`, off
`ObstacleField.ceilingAt`). The push-out takes a lintel for a wall, so a jump
that put the head in one used to be thrown back by its nearest face: at a rail
under a 3.2 m header, against the 3.39 a full jump needs, that was one jump in
five. The ceiling is asked with the push-out's own circle and band, so the two
cannot disagree about what is overhead. It is asked half a metre AHEAD too, or
a head that rose behind a lintel is held against its face until the body is too
low to clear the sill (Sarab's flats, whose beams hang under a higher slab). And
the jump keeps its own clock: a head that is stopped does not end the jump,
which dropped the body back in front of rails it had the height for.

**Sampling the whole map on a half-metre grid at four standing heights is the
WRONG test and says so loudly**: 1.2% of 914k samples disagree on Hollowmere,
2.9% on Greyfen. Nearly all of that is an artefact of asking about positions a
body cannot occupy. Where the probe's origin lands a few millimetres *inside* a
ramp, `pickWithRay` starts within the mesh, punches through it, and reports the
UNDERSIDE — 0.347 for a surface at 0.653. The ray is the one lying there.

**The right domain is the nav graph's walkable surfaces** — every (cell, height)
pair the game says a body can stand on. Over those the two agreed on 99.8% and
disagreed on 116 running in opposite directions, and the second class was the
blocker:

- At the Hollowmere rim the analytic reports 1.2–3.4 m, the nav graph agrees
  with it, and the RAY finds nothing at all and falls back to the terrain.
- Along one Greyfen fence line the analytic reports a surface 0.5 m up that the
  ray passes straight through.

**What closed it was a footprint, and it was in the shared primitive rather than
in the query.** `topFaceAtLocalZ` extrapolated a box's top-face PLANE across the
footprint `halfDepth` describes — which is the SOLID's ground projection, and for
a pitched box is wider than the face sitting on it. The top face's own projection
is an interval of half-width `(d/2)|cos|` centred on `(h/2) sin`, so the solid
reaches `h |sin|` further at one end, and across that strip the plane kept
climbing at `tan(rotX)` over ground it had run out of face for. At the far edge
it overshoots by exactly one `slabThickness`. `boxGeometry` now gates every
height query on `topFaceHalfDepth`/`topFaceCentreZ`; `halfDepth` is untouched and
still owns every question about where a box IS.

**Validated against a brute-force downward ray at the real rotated box**: 640k
samples over 400 random boxes pitched to ±60°, and the new gate answers on
exactly the spots where that ray lands on the top face, to 4e-12 m, and declines
on exactly the spots where it does not. The old gate answered on 1.5% of samples
with nothing standable under them at all, by as much as 6 m.

**On the shipped maps it is nearly invisible, and that is the honest headline.**
Every pitched box in all four maps is a stair flight or its parapet at 8.3–19.3°,
so the widest strip anywhere is 0.343 m against a 1.5 m nav cell. Re-run over
every walkable surface on all four maps, the old gate and the new one give
IDENTICAL answers at every one of them, and the nav graph loses four surfaces on
Coldharbour and none anywhere else. **The fix is what makes the switch safe, not
what makes it worth doing** — and it would have been a live bug on the first map
authored with a steeper pitch.

**What is left disagreeing with the ray is the RAY.** Over every walkable
surface: 0 on Hollowmere, 0 on Greyfen, 431 on Coldharbour and 8 on Harrowmead.
Every Coldharbour one is a cell centre at x = ±160.25, inside the rim wall
(`ridge-e-col`, 160→162): the ray starts inside that box, punches through and
reports its underside at 0, where the analytic reports the terrain at 1.2. Every
Harrowmead one is a cell centre at x = 120.25, exactly on the outer face plane of
a 0.5 m wall — the analytic includes the boundary, Babylon's triangle test misses
it, and the analytic is the one that agrees with the nav graph the bots walk.

**What it costs, measured on the Windows box in a live warm round**, per probe,
against the ray it replaces at the same 2,000 walkable positions:

| map | ray | analytic | |
| --- | --- | --- | --- |
| Hollowmere (240 m) | 0.106 ms | 0.0002 ms | 634x |
| Greyfen (240 m) | 0.099 ms | 0.0002 ms | 458x |
| Coldharbour (320 m) | 0.123 ms | 0.0004 ms | 350x |
| Harrowmead (400 m) | 0.101 ms | 0.0003 ms | 356x |

The ray reads lower here than the 0.483 ms measured in the frame
(`docs/profiling.md`, beside the `render` bar) —
this is a tight loop with warm caches and that is a live frame — so the RATIO is
the trustworthy half, and either way the analytic is a rounding error. **What
actually matters is the exponent, not the constant**: the ray was O(meshes in the
scene) and this is O(boxes in one 4 m bucket), which is the difference between a
probe that grows with the map and one that does not.

## Rays: the substitution audit that retired the pick

Every ray in the game is answered by `RayWorld` off the colliders' own boxes
(`CLAUDE.md`, the collider section). This is how the substitution was proved,
and the two classes of disagreement it found.

Under a NullEngine, off `buildServerWorld` (which stood the collider meshes up
then; `BABYLON_EXIT.md` X2.3 took them away), **8,000 seeded rays per map per question** — 4,000 eye-height at
55/120/180 m, 2,000 short from inside geometry, 2,000 straight down — compared
`scene.pickWithRay` against `RayWorld` on all four shipped maps. **32,000 rays
each way. Every disagreement is one of two things and neither is a geometry
bug.**

**Class 1 — Babylon's picking is FUZZY by `Ray.epsilon` and the analytic is
not.** `Ray.intersectsTriangle` accepts a barycentric outside the triangle by up
to `Epsilon` (1e-3) — the guards are literally `bv < -this.epsilon` and
`bv + bw > 1.0 + this.epsilon`. Thirteen rays out of 32,000 stopped on geometry
the boxes say they miss, and **every one had a minimum barycentric between
-2.7e-4 and -9.2e-4**: all inside that tolerance, none inside the triangle. On a
jungle trunk's 13 m face that skin is about a centimetre, and along a grazing
ray it reads as up to 314 mm of distance (Coldharbour's worst). So the pick was
reporting hits on a phantom shell around every collider; the analytic does not,
and **the analytic is the one that agrees with `colliderBoxes` — which is what
`NavGrid`, `CoverMap`, `ObstacleField`, `server/validate.ts` and the collision
bake all read.** Greyfen has most of them (a jungle of ~950 tall thin trunks
maximises the absolute slop); Hollowmere has one.

**How that was established, because three hypotheses were wrong first.** The
merged clump mesh was suspected — its vertices match the boxes to 5e-7. Then
`MergeMeshes` — the same boxes as LOOSE meshes miss exactly where the analytic
does. Then float32 — a centimetre is five orders too big for it at 86 m. What
settled it was a manual Möller-Trumbore over the picked mesh's own vertex
buffer, which **found nothing** where `scene.pickWithRay` reported a hit, and
then `Ray.epsilon` in `node_modules`.

**Class 2 — a coincident surface, which is a tie rather than an error.** A prop
is planted with its foot on the ground, so the bottom face of its box and the
terrain under it are the same plane and a ray reaches both at the same distance;
the measured deltas run from 1e-15 to 3e-7 m. Which one answers decides nothing
but `RayHit.surface`, i.e. which spark the impact throws. `RayWorld`'s
`COINCIDENT` (1e-4 m) resolves it the way the pick did — the collider wins,
because `scene.meshes` is in creation order and every collider is made before
the floor's clones — and that closed 64 of the 67 on Hollowmere. **About 26 of
32,000 still tie the other way**, and no rule can satisfy both directions; what
it costs is a dirt spark where there was a stone one, on a round landing exactly
where a collider is flush with the ground.

**Agreement after the tie-break: 99.66% to 99.99% per map per question**, with
100% of the residual accounted for by the two classes above.

## Looking at a map: the viewer

`F2` in a dev build raises the MAP VIEWER over a round (`src/viewer/`, a lid:
`docs/states.md`, "The map viewer's lid"): a free camera, a 2D plan of the nav
graph and the layout's marks in its panel, the validation list and a work light.
It edits nothing — a map's generator is its only author (`npm run maps:check`) —
and it draws nothing in the world: the plan is a canvas in the panel
(`BABYLON_EXIT.md` row "X5.3, the viewer's overlays"). It replaced the map editor,
which `BABYLON_EXIT.md` X5.3c deleted; what the editor knew about READING a map
survives here, in its own words (`docs/editor.md` and its modules' headers, moved
verbatim — "the overlay" is the viewer's plan now, painted by `viewer/navPlan.ts`
and `ViewerPlan.ts`, and "the editor" what looks).

### What the nav colours mean

Three colours, and the middle one is the reason this exists:

- **green** — walkable: the flood fill reached it, bots can stand there.
- **red** — standable but never reached. Sealed courtyards and decks lifted
  just past the 0.6 m step height look identical to green ground in the
  viewport and are completely dead in play. This is the single most useful
  thing the editor draws.
- **amber** — reached, but with no route to the selected objective.

### What `validate` checks, and the bug behind each check

**The validation list ranks honestly, and the ranking is the design.** Errors are
definitely broken and are zero on a healthy map: a control point whose centre is not
standable (the Flag-C-on-the-well bug), and a flag or spawn unreachable from a home
spawn. Warnings need a human: the biggest is "standable ground nothing can reach",
which is *also* how a roof and the top of a boulder look. `validate.ts` filters both
out — roofs by height above adjacent walkable ground, prop stands by flatness — but
the nav grid cannot distinguish a boathouse deck from a large flat collider top, so
a handful survive on Hollowmere while it plays perfectly well. Read that number as a
**delta**: note it, move a wall, look again. `makeIslandTest` is shared with the
overlay so the red cells on screen are exactly the reported findings.

**A cell id decomposes as `cell = cz * dim + cx`, which is `NavGrid`'s convention
and not negotiable here** — `cell % dim` is the X column, `Math.floor(cell / dim)`
is the Z row. Every check in `validate.ts` had those two the other way round, and
the reason it survived is worth knowing before anyone writes the next check: the
8-neighbour table is closed under transposing `dx`/`dz`, so a walk over it gives
bit-identical answers, and only the step that leaves the grid for WORLD space is
wrong. So the bug hides in exactly the two places that matter. `validateClearance`
probed the obstacle field at the map's mirror image and reported **177 spots on
Greyfen and 813 on Hollowmere that do not exist — the true count is zero on both**,
while 659 and 1,286 surfaces respectively do get a genuine push-out and every one
of them lands somewhere walkable. An island's `at` flew the camera to a point
reflected across the diagonal. Neither looks wrong: a transposed probe still lands
on real geometry, and a mirrored camera position still shows you *a* part of the
map. `navOverlay.ts` had it right all along, which is why the overlay and the list
quietly disagreed about where a finding was. `cellX`/`cellZ`/`cellOf`/`worldOf` at
the top of the file are now the only decomposition; use them.

That flatness filter is why terrain is checked directly by `terrainGrade` rather
than left to `islands()`: a sculpting brush is a machine for producing unreachable
ground, but a flat pit floor looks exactly like the top of a boulder to the island
heuristic, so the one finding worth having is the one it suppresses. `terrainGrade`
scans every edge of the height grid against `MAX_WALKABLE_GRADE` and reports a count
with the worst offender's location — one finding per cell would bury everything else.

The `structure()` checks exist only because entries can be deleted: a duplicate flag
id silently merges two flags' flow fields (they are keyed by id), a spawn naming a
flag that no longer exists is skipped by `ConquestSystem` without saying so, and a
team with no home spawn deploys at the origin. None can happen by dragging
something, and all are errors.

### The work light

Hollowmere is a night map: fog closes at 78 m, ambient is a dim blue, and
most of what you see is silhouette. That is the point in play and useless for
building — you cannot judge a roofline you cannot see, and half the map is
past the fog wall.

So the editor can push the lights up. This is a pure spec transform, applied
with `applyEnvironment`, which only writes shader uniforms and the clear
colour — idempotent and cheap enough to toggle per keypress with no rebuild.

Three fields are deliberately NOT touched: `floorColor`, `ridgeColor` and
`ridgeScreeColor` are baked into the ground and rim materials by
MapBuilder.buildValley, so changing them would need a full map rebuild to
take effect. Everything the work light does is uniform-only. This is also
why the rim's SHAPE lives on MapLayout rather than here — see RidgeSpec.

(`viewer/workLight.ts`; the viewer opens with it ON, the editor's default, and
lowering the lid puts the map's own environment back. The editor's floor picker
and `saveEnvironment` were deleted with it: `environment.ts` is hand-authored,
row "X5.3, environment tuning".)
