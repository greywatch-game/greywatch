# Rendering: lights, fog, ink and the sky

The four light terms and the sixteen slots, the three passes that owe their own
fog, the constraints that look like bugs if you undo them, how much of the map the
frame is allowed to walk, and the painted sky. Split out of
[`CLAUDE.md`](../CLAUDE.md), which keeps the summary; this file is the contract
for `LightingSystem`, `ShadowSystem`, `CelMaterialFactory` and its
`ShadowBindings`, `WorldCulling`, the shaders and `Sky`.

## The scene has no Babylon lights

Cel materials carry their own `lightDir`/`lightColor`/`ambientColor`/
`skyLightColor` and a packed array of up to `MAX_POINT_LIGHTS` (16) point lights as
uniforms; `LightingSystem` is the sole owner of dynamic light and uploads the
winning slots via `CelMaterialFactory.setPointLights()` once per frame. Adding a
`PointLight`/`HemisphericLight` would affect no cel-shaded mesh (and since
`BABYLON_EXIT.md` X6.1h there is no scene to add one to).
Effects (sparks, neon, reticles) wear the unlit emissive keys
`mats.getEmissive()` hands out (unlit `StandardMaterial`s until
`BABYLON_EXIT.md` X6.1c) and are unaffected by lighting;
the map's block-merged windows and lamps are moved off them onto the emissive
palette (`mats.getEmissiveWorld()`), which draws the same unlit colour per
vertex.

**A fixture's flicker PHASE is SEEDED, and the reason is a picture rather than
a simulation.** `LightingSystem` draws each phase from `FLICKER_SEED`'s stream
— re-seeded in `clear`, so a phase is a function of the map and the fixture's
place in the layout rather than of how many rooms the process has already
built. Nobody can tell one lantern's flame from the same lantern's flame a boot
earlier, so this buys nothing in play; what it buys is that a FROZEN frame can
be reproduced. The phase is the one term in a lit frame that pinning the clock
cannot reach, and while it was `Math.random()` two boots of the same village
lit the same lamp to two different intensities — measured across two processes
with every clock, uniform and camera provably identical, up to 1.0/255 mean
channel error over a lamp-lit street, which is over any tolerance a reference
set is worth checking against. It is the same rule `world/rng.ts` already
states for scatter, kept for a different reason.

**Nothing drawn outside the cel shader gets fog for free, and everything that
draws outside it owes the same fade.** The fog is a uniform on the cel materials
and a per-pixel `mix` in their fragment shader; **three** passes never run it.
Babylon's outline renderer wrote `outlineColor` flat (its whole fragment shader
is `fragmentOutputs.color = uniforms.color`), the glow builds its bloom from a material's
emissive colour, which says nothing about where the mesh stands, and
`getEmissive()`'s unlit material — every lit window, flame, ember,
tracer, spark and team-colour bar — draws a flat colour with lighting disabled.
All three take their fog from the one published by
`CelMaterialFactory.setEnvironment`, so nothing can describe different weather
from the wall it hangs in front of — but they take it at **different
granularities, and the difference is forced**:

- **The INK fades per PIXEL, and it gets that for free.** `shaders/CelInk.ts`
  is a full-screen pass over the depth buffer, so it has the distance to every
  pixel in hand and evaluates the cel shader's own `t * t` curve exactly, over
  the MAP's fog band. **Roughly 230 lines stood here and every one of them was
  about the hull this replaced**, which could do neither: `OutlineRenderer`
  hardcodes its `uniformsNames`, so the fade could not be a uniform at all and
  `OutlineFog` had to recover the distance from the rows of `viewProjection` and
  BAKE the fog colour and range in as literals — which meant re-baking on every
  environment change, which meant making Babylon forget compiled programs, which
  was the only place in this tree that touched the compiled-effect cache and
  carried three separate hard-won rules about ref-counting draw wrappers. It is
  all deleted. The per-mesh half went with it: `BlockMerge` gives one mesh per
  48 m block and 50 of Greyfen's 687 outlined meshes spanned the ENTIRE fog band,
  so a per-mesh ink fade left the far half of a block in clear ink over a wall
  that had already gone; `updateOutlineScales` thinned the WIDTH to paper over
  that, and a line of un-fogged ink is as visible thin as thick.
- **The bloom fades per MESH**, through `fogAmountAt` in `Game.bloomColour`
  (`glow.customEmissiveColorSelector` while the glow was Babylon's). The glow map is generated from a material's
  emissive colour with no per-pixel hook at all, and it is affordable here where
  it was not for the ink: a bloom is a soft blob with no edge to misplace, and
  only 4 of 290 emissive meshes span more than half the fog band.
  **The emissive palette is the exception, and fades its bloom per PIXEL**
  (`shaders/EmissiveWorld.ts`; our renderer's mask program, `WorldGlow`): one
  of its surfaces is every lamp in a 48 m block whatever its colour, so a
  centre would fade the near window as if it stood at the far one. No
  per-mesh fade reaches it — no mesh is made of it (X3.7b), and
  `WorldGlow`'s rule hands its colour over at a fade of 1 — and the mask
  evaluates `fogAmountAt`'s curve at each pixel instead — see "The emissive
  palette" below.
- **The emissive material fades per PIXEL.** While an unlit emissive was a
  Babylon `StandardMaterial`, it did so through a `MaterialPluginBase` in
  `src/shaders/EmissiveFog.ts` that injected the same curve at
  `CUSTOM_FRAGMENT_MAIN_END` (a plugin *can* declare real uniforms, so a fog
  change was a buffer write; distance was `vPositionW` against
  `vEyePosition`, both unconditional in `default.fragment`). It was inert from
  `BABYLON_EXIT.md` X5.4h and deleted at X6.1c, when every material became a
  key of ours: **every unlit draw is our renderer's**, and each one's WGSL
  carries that plugin's arithmetic term for term (the same `(d - start) *
  (1 / span)` pair, `CelMaterialFactory.emissiveFogRange`, the same `mix`) —
  the map's MERGED emissives through the emissive palette, the rest through
  the weapon's, the pools' and the visors' emissive programs — so the frame is
  the same pixel it was.

That this was invisible for a whole map is the point: on Hollowmere unfogged ink
is near-black against near-black fog and an unfogged glow reads as a lamp doing
its job. **A bright fog is what makes an un-attenuated pass obvious**, and
Greyfen showed it — six chapel windows that were three saturated cyan bars on a
wall faded almost to white, and a cottage window measured at 77.6 m, inside a
`fogEnd` of 78, coming back rgb(249,177,92) against its own `#ffb257` over a fog
of rgb(194,204,212). **Fading the bloom is not fading the thing**: the selector
dimmed the halo around that bar and left the bar. With the plugin the same pixel
reads rgb(196,204,210).

**The three obvious cheaper fixes for the emissive pass are all wrong, and the
first one is the trap.** `scene.fogMode` would have been one line —
`StandardMaterial` has fog built in — but Babylon's is linear/exp over VIEW-SPACE
z where the cel shader's is `t*t` over the RADIAL distance, so a window over-fogs
against its own wall through the whole middle of the band and disagrees by up to
1.4x at the corners; it is also scene-wide, so the sky would need opting out
by hand. A `ShaderMaterial` of our own loses `material.emissiveColor`, which is
what the glow's mask reads to decide what blooms — every lantern, tracer, visor
and reticle in the game stops glowing.

**THE INK'S TINT NEEDS NO DERIVATION NOW, AND THAT IS THE OTHER HALF OF WHAT
WENT.** The hull's ink was UNLIT — `albedo * tint` with no light term at all —
laid over a surface that was `albedo * light`, so a constant tint inverted into a
bright HALO the moment the light fell under it, and it flipped with the SHADOW
rather than with distance: on Greyfen a trunk in the sun was outlined in ink and
the same trunk two steps into the canopy's shade was outlined in something twice
as bright as itself. What that cost was a per-map, per-CHANNEL derivation from
`ambient * (1 - CONFIG.ao.strength)` — the darkest light the shader can put on
any pixel — with a headroom factor for the albedo weathering on top, plus a
`fallbackColor` bound for the textured materials that have no albedo to recover,
plus a re-ink of every registered mesh whenever a map changed. `CelInk`
multiplies the pixel that is ALREADY THERE, lit, shadowed, fogged and weathered,
so it is under the light term as arithmetic and cannot invert whatever a map
does. `CONFIG.graphics.ink.tint` is a constant again.

**What is left LIGHT after all of that is the fog, and it is meant to be.**
Past the fog wall the ink IS the fog's colour — a dim grey-green on Greyfen, cream on
Harrowmead — and the surface it outlines is that same colour, because they
dissolve on one curve. A silhouette against the SKY is where that reads as a
bright line, the sky being the one thing in the frame the world's fog never
touches; the object behind the line is equally pale, so the line is not brighter
than what it belongs to.

**A fifth term modifies two of the four, and it arrives as a VERTEX ATTRIBUTE
rather than a uniform.** `world/vertexShading.ts` bakes per-vertex ambient
occlusion once per map build, out of the collider boxes `MapBuilder.collider()
already records plus the terrain under them, and the cel shader multiplies it
into the flat ambient and the sky fill — **not** the key light, which the shadow
map already owns, and **not** the point lights, for the same reason those ignore
the shadow map: a lantern in a doorway has to light the doorway.

Six rules about it, and the first is the one everything else rests on:

- **Occlusion lives in the colour buffer's ALPHA, and 1 means unoccluded.** A
  mesh with no colour buffer leaves that attrib array disabled, and a disabled
  generic attrib reads `(0, 0, 0, 1)` — verified in
  `ThinEngine._bindVertexBuffersAttributes`, which `continue`s past a missing
  buffer after `unbindAllAttributes()`. Alpha therefore defaults to exactly the
  neutral value, so the pooled bot rigs, the viewmodel's meshes, the grenades and
  the death cam's stand-in body are all correct **without carrying a buffer at
  all** — no define and no branch (under WebGPU Babylon bound one float 0,
  which widens to the same `(0, 0, 0, 1)`; our renderer feeds the bodies
  exactly that since `BABYLON_EXIT.md` X4.1d, "The bodies, ours"). RGB defaults to 0, which is
  not neutral for a multiplier, which is why the green channel is used as a
  *mask* (1 on baked world geometry) rather than as a second multiplier.
- **The bake runs AFTER every merge, and cannot be moved earlier.**
  The merge (`mergeTransformed`, `src/geometry/buffer.ts`, as Babylon's
  `VertexData.merge` before it) throws `"Cannot merge vertex data that do not
  have the same set of attributes"` the moment one member of a group carries
  `colors` and another does not, and it has no attribute-aligning path to turn
  on. **Last is still before the UPLOAD**: it runs on the world's record
  (`WorldSurface`, `world/worldGeometry.ts` — the floor's patches, the rim and
  every merged surface), reading each part's arrays and its world matrix as
  `worldMatrixOf` composes it (the float32 numbers `computeWorldMatrix(true)`
  made of the mesh when the bake ran on meshes), and our renderer uploads
  the colours with the rest (`worldRecords` hands them over; the adapter
  that kept `hasVertexAlpha` false on a mesh went at X6.1g). Baking last also makes a positional
  estimate legitimate: two meshes meeting at a corner are in different merge
  groups (the merge is per colour), and shading a vertex from where it *is*
  rather than from what it belongs to is what makes the two sides agree.
- **The BLUE channel is the one that is SIGNED, and nothing may clamp it in the
  walk.** It carries the WEAR ramp as a straight line through 1 at a footing and
  0 at `CONFIG.wear.height`, and it goes negative above that on purpose. A box
  part has eight corners and no vertical subdivision, so a wall's only samples
  are its footing and its eaves and the rasteriser joins them with a straight
  line whatever is written there — which means a curve baked in the walk is not
  the curve it was written as (on a 3 m wall, head height still carried 0.47 of
  full grime, and the term read as a building that is a bit darker rather than
  one with dirt on it), and a bottom clamp at the eaves drags the stain's top
  edge up to the eaves with it. Height above ground is itself linear up a
  vertical face, so the LINE interpolates exactly. `CONFIG.wear.falloff` is a
  uniform, spent per fragment, and so is the grain that breaks the line's edge.
  The neutral default survives it: 0 is the TOP of the ramp, which is clean.
- **The same channel says INSIDE from OUTSIDE, and the probe that decides it is
  sized against the worst EAVES in the kit.** Splash-back and rising damp are
  weather, and a height ramp has no opinion about which side of a wall it is
  looking at — a wall box's two faces are the same four corners with opposite
  normals, so the term climbed the inside of every enterable building exactly as
  it climbed the street front. So a vertex whose ramp is still live steps
  `CONFIG.wear.shelterProbe` out along its own **normal** and asks whether any
  collider box stands over that spot with its underside clear of
  `CONFIG.wear.shelterCover` above the ground; a sheltered one is written 0.
  The step is what makes it work and it is the part that is easy to get wrong:
  a vertex asking about its own xz is under its own building's roof collider
  from either side of the wall. **0.6 m is not enough.** It clears a cottage's
  `gableRoof` (0.35 of overhang, 0.18 past the face once the wall's half
  thickness comes off) and falls 25 mm short of a JETTIED townhouse, whose roof
  rides the oversailing upper storey and reaches 0.63 m out over the ground
  floor — measured on Hollowmere, that took the grime off the whole ground
  floor of every townhouse in the village, one clean facade on the square
  between two dirty neighbours, and it cost 3.2% of the lanterns vantage's
  pixels against 0.53% at the shipped 1.2 m. What bounds the probe above is the
  shallowest room in the kit (6 m deep, so 2.8 m of cover in front of a wall's
  inner face) and `CONFIG.ao.radius`, whose `pad` the index was built with.
  **Two things keep the channel safe to interpolate**: cover must clear the
  VERTEX as well as the ground, so shelter is monotone in height and a face can
  go from a dirty footing to a clean top but never the other way; and the probe
  is skipped wherever the line has already gone negative, which is both the
  conservative direction (writing 0 over a negative would RAISE it, and 1 at a
  footing against 0 at the eaves is grime up the whole wall) and where the cost
  goes — every vertex above `wear.height` pays nothing, and the probe does not
  show up over the bake's own run-to-run noise on either the smallest map or
  the biggest.
- **`hasVertexAlpha` must stay false.** `setVerticesData` does not set it, and
  the world is opaque — the alpha here is a lighting term, not a transparency.
- **Only a CEL-SHADED mesh may be given the buffer**, and `visuals` is not all
  cel materials. The cel shader reads a colour buffer as a lighting term;
  `StandardMaterial` read it as a *colour* and multiplied its output by it,
  with `Mesh.useVertexColors` defaulting to true and nothing but the buffer's
  absence to turn the `VERTEXCOLOR` define off. `mergeByMaterial` emitted one mesh
  per material, so every lit window, brazier flame, ember and sign arrived in
  `visuals` as a `block<x>,<y>-emissive-#rrggbb` drawn with an unlit emissive
  `StandardMaterial` — 42 of them on Hollowmere. Baking `rgb = (0, 1, 0)` onto
  those multiplied each one by pure green, so the village's lanterns and fires
  rendered as green blobs *inside their own correctly-coloured bloom*, since the
  glow builds its halo from `material.emissiveColor` and never saw the
  vertex buffer. The bake gives the buffer to the cel program's keys alone
  (`takesShading`, which asks `isCelMaterial`), and so not to the fire or the
  emissive palette, onto which those windows and lamps have since moved.
  Until `BABYLON_EXIT.md` X6.1c it skipped anything whose material was not a
  `ShaderMaterial`, and those two by name (`isFlame`, `isEmissiveWorld`).

**A map's GRIME is the MAP's and its ramp is not** (`EnvironmentSpec.wear`
against `CONFIG.wear`), and the split is the one every override in this file
makes: how splash-back and rising damp climb a wall is physics and is the same
in every village, while what colour a place's dirt is and how much of it there
is are claims about that place. Absent is CLEAN, so a map that says nothing is
unaffected. **What the BAKE stores is a straight LINE and never the curve** —
1 at the footing, 0 at `wear.height`, SIGNED above it and clamped by nobody —
because a box part has two vertical samples and the rasteriser joins them with
a straight line whatever is written there, so a baked curve arrives as a wash
up the whole wall and a clamp at the eaves drags the stain's edge up with it.
The falloff, the strength and the GRAIN that breaks the tide line into runs are
all uniforms, which is what lets a map be dirtied without a rebuild and why the
viewer's work light re-derives it with every other palette field. **It is also
only on the OUTSIDE, and the BAKE decides that rather than anything a builder
declares** — a vertex steps `wear.shelterProbe` along its own NORMAL and is
clean if a collider stands over that spot, so a wall is dirty on the street and
dry in the parlour. **That step has to clear the deepest EAVES in the kit and
stay inside its shallowest ROOM**, so a structure that overhangs further than a
jettied townhouse owes it a look. **Sarab is the one that INVERTS** — blown
dust is LIGHTER than the wall it settles on, where every other map's dirt is wet
and darker — so nothing may assume the term only ever darkens.

The same buffer's green channel gates the cel shader's **albedo weathering**, a
slow value-noise drift over world position that stops a 48 m merged block
arriving as one flat tone. It is keyed on position rather than on anything
per-object because that survives the merge for free — and it is gated because a
world-keyed term on a *moving* mesh makes it shimmer as it walks.

### Snow, and the ice under it

`EnvironmentSpec.snow` lays snow on everything that looks up and has no roof over it: roofs,
wall heads, stairs, boulders and boughs. Three things have to be known and each is asked
where it is cheap.

- **Whether the sky can reach it is the BAKE's**, and it had a channel to say it in. The wear
  ramp in the blue is only ever drawn on what is upright, so on a map with snow a face looking
  up (`CONFIG.snow.level`) carries `SNOW_OPEN` or `SNOW_SHUT` instead (`world/snowMark.ts`).
  The top of a box its builder calls `trodden` (`BoxSpec.trodden`, a wharf's deck) carries
  `SNOW_TRODDEN`, a share between the two: bare, with drifts of it left lying.
  Both are far under the ramp's zero, so the grime draws nothing there. **A roof is a box
  broad both ways and 0.3 m or more over the face**: a wall standing on a roof's edge is over
  that edge's corners, and counted as a roof it bared half of every tier of the ore mill. A
  map with no snow bakes exactly what it did.
- **How far it looks up is the fragment's**, off the TRUE facet and never a slate's relief,
  with value noise breaking the edge, so a steep roof holds it in patches.
- **The light is asked after the cover is**: under snow and on ice the normal goes back to the
  facet's, or the slates' courses are lit through a hand of snow.

The FLOOR is not covered, being snow already (`floorSurface: "snow"`). **That pattern has no
shape big enough to see, and a snow map's moon owes it a height**: the key falls in bands whose
edges are at an eighth, three, five and seven of the facet's cosine, a white floor shows which
one every grain of it is in, and a ridge of a few centimetres or a level floor lying on an edge
comes out as marbling or speckle. Keep `-direction.y` near a half, three quarters or one. And **a road
never is covered**: both are textured ground, which the block leaves out. A hull is left out too, its blue channel
being its own dirt.

**A floor of snow is lit as DRIFT and not as facets** (`FloorSurface.soft`, `isSoft`): a facet
per 4 m triangle put a lattice of diamonds over every bank, on a floor pale enough to show each
one. The material reads the interpolated normal (`CEL_SMOOTH`) and `terrainPatches` states it: at
each corner of each triangle the mean of those meeting there, **less any past a crease from its
own** (`DRIFT_CREASE`), or the ground at a retaining wall's head takes the drop's normal and goes
dark for a whole cell. They are read off the lattice and never off the block, so two blocks agree
along their edge. **The shape does not move**: the positions and the triangles are the facets'
own, so nothing that stands on the floor is told. The mountains round such a map take
`getSmooth`, whose mesh already shares its corners. Every other floor keeps its facets.

**The ice is wherever the floor is lower than `snow.ice.below`**, so the generator decides it
by height: the fjord is dead level at one figure and what is raised over it is a drift. The
edge between them wanders only upward from that figure, because level ice stands at it to the
centimetre and a wander reaching it would speckle all of it. It is drawn dark with two sets of
cracks and hands the sky back at a graze, unbanded for the glazing's reason. **It is a picture
alone**: a body walks on it as on the rest.

### Frozen materials: the define set is pinned per submesh, per pass

**RETIRED at `BABYLON_EXIT.md` X6.1c, and kept for its argument.** Since then
no material the factory hands out is a Babylon object: a material is a KEY of
ours (`shaders/MaterialKey.ts`) and what draws is the recipe beside it, so
there is no define set to rebuild, no `isReady` to ask and nothing to freeze.
`remember` stays as the one door into the cache — so no creation path files
one by omission — and freezes nothing. What follows is what the freeze was,
and what it bought, while the cel materials were `ShaderMaterial`s: a future
material layer that rebuilds anything per ask owes the same question.

**Every material `CelMaterialFactory` handed out was frozen, and `remember`
was the one door into the cache** — the six creation paths all filed through it, so
no future seventh could leave one unfrozen by omission. The water's factory
froze on the same argument at its single return (the grass's two materials did
until `BABYLON_EXIT.md` X4.6c took them out of Babylon).

**What freezing skips is the ASKING, not the answer.**
`ShaderMaterial.isReady` is called for every submesh of every draw — in the
main pass, and again in the shadow pass — and before it can answer it rebuilds
the material's whole define set from scratch: a `defines` array, an `attribs`
array, a `#define ...` string per entry (several of them built with template
literals) and a `join` over the lot. It then compares that string to the one
already sitting on the draw wrapper, finds them equal, and discards all of it.
For a material whose defines are fixed at construction — which is every
material in this tree — the answer is the same string every frame for the life
of the material. Measured with Chrome's sampling heap profiler, that walk is
**a fifth of everything this game allocates**: the `join` alone is 9.0% at 19 kB
a frame, with `isReady`'s own body another 7.5% on top.

`Material.isFrozen` is read at the top of `isReady` and returns the cached
verdict when the draw wrapper already holds a ready effect. That is the whole
mechanism.

**It does not stop uniforms, and that is the thing to check rather than
assume.** What gates the uniform push in `ShaderMaterial.bind` is
`_mustRebind`, which is `subMesh._drawWrapper._forceRebindOnNextCall ||
scene.isCachedMaterialInvalid(...)` and does not consult `isFrozen` anywhere.
So the light array, the fog, the eye, the palette and the wind keep flowing
exactly as before — `updateWind` and `updateCamera` walk this same cache every
frame and were unaffected. The only other `isFrozen` read on the bind path
guards morph-target influences and baked vertex animation, and this game has
neither: the soldier rig is joints driving separate meshes, not GPU skinning
(our own joints since `BABYLON_EXIT.md` X4.1a, `entities/rigJoints.ts`, each
mesh handed its world matrix through `freezeWorldMatrix`).

**What it pins is ONE SUBMESH's effect in ONE pass, and what would break that.**
The defines `isReady` rebuilds are not constant across meshes — they vary on
exactly four counts, all of them read off the mesh rather than the material:

| what varies | the define it adds |
| --- | --- |
| a vertex `color` buffer on the mesh | `VERTEXCOLOR` |
| instancing / thin instances | `INSTANCES`, `THIN_INSTANCES`, `INSTANCESCOLOR` |
| bones (`useBones && computeBonesUsingShaders && skeleton`) | `NUM_BONE_INFLUENCERS`, `BONETEXTURE` / `BonesPerMesh` |
| morph targets | the influencer count |

**These materials store their effect PER SUBMESH, and that is what makes
sharing one safe.** `ShaderMaterial`'s constructor defaults
`storeEffectOnSubMeshes` to true (in 9.19.1 as in 9.28.0) and nothing in
`src/` passes false, so the frozen fast path reads `subMesh._drawWrapper` — a
wrapper per submesh per render pass — and `bind` draws with `subMesh.effect`.
Two meshes wearing one frozen material that disagree about a row above each
compile their own effect on their own first draw, and neither can be handed
the other's. **The width of the cache key is therefore NOT a correctness
question for the freeze**: a key that let a world material reach a rig would
compile a second effect for the rig, not mis-draw it. (An earlier version of
this section said the opposite — one wrapper per material — and measured the
four big maps to show no material was worn across a disagreement, 0 of 35 /
113 / 95 / 83. The measurement was true and the premise it guarded was not.)

**What CAN go wrong is one mesh changing under its own wrapper.** Once a
submesh's wrapper has been ready in a pass, the fast path answers from it
without looking at the mesh again, so a mesh that GAINS or LOSES a colour
buffer, bones or morph targets after its first draw keeps the effect it
compiled first — a silently wrong draw rather than a crash. The one row the
fast path does re-check is instancing, thin instances included
(`_wasPreviouslyUsingInstances`). Nothing here does any of the rest today:
`vertexShading` bakes the colour buffer into the record before the mesh even
exists. A mesh that must change one of those after it has been drawn
owes `resetDrawCache()` on it, which throws its wrappers away.

**Freezing at creation is deliberate.** The fast path also requires the wrapper
to have been ready at least once, so a material frozen before its first compile
simply falls through to the full path until it has an effect — which means
there is no "freeze once warm" moment to find, and no state to get wrong. It
also means a pass this material has never been drawn in (a probe's first bake,
the shadow map's first frame) compiles normally.

**What it bought is ALLOCATION and not frame rate**, and the distinction is
worth keeping straight: A/B'd in one session with the freeze toggled every six
seconds, allocation fell 18–25% on every map, while frame rate over the same
paired windows stayed inside the noise (Sarab, re-measured at the real viewport
with a real roster: −0.8% over five paired reps). **Do not quote a frame-rate
number for this from `gate.mjs`** — cross-session runs on this box differ by up
to 45% for no reason, and an earlier version of this paragraph did exactly that
and was wrong (`VERIFYING.md` carries the warning and `installMs` is the
control that catches it). **The picture is byte-identical** — `bank.mjs
--check` over 21 vantages on all six maps, 0% of pixels differing, against a
reproducibility floor of 0.000%.

`docs/profiling.md`, "Uncapped, the collector reading lies", carries what the
allocation was costing in the first place.

A/B'd in ONE session, alternating frozen and unfrozen every six seconds, three
paired windows a map:

| map | allocation, unfrozen -> FROZEN |
| --- | --- |
| cinderhaven | 67.2 -> 50.4 MB/s — **-25.0%** |
| sarab | 80.1 -> 59.8 MB/s — **-25.3%** |
| coldharbour | 91.4 -> 72.2 MB/s — **-21.0%** |
| hollowmere | 79.7 -> 65.2 MB/s — **-18.3%** |

**What this is WORTH is no longer clear, and that is honest rather than
coy.** It was taken to make collections rarer, on a headless reading of
1.5-1.8 collections a second — and a capture off the real machine at a real
frame rate reports **0.06/s**, because the allocation that matters is per
SECOND and uncapping inflates it (`docs/profiling.md`). So this removes a fifth
of a pressure that may not have been costing anything on the hardware in
question.
It is kept because it is free, provably identical in the picture, and the
right thing on a device that IS collector-bound — a phone holding 30 fps has
the frame budget this was measured against, inverted. **Do not cite it as a
hitch fix.**

## The irradiance volume: bounce light, sky occlusion, lamps that stop at walls

`systems/GiVolume.ts` owns it — its CPU half, which decides everything — and
`render/GiCompute.ts` is its GPU half, OUR renderer's since `BABYLON_EXIT.md`
X5.1b (below, "Its GPU half, ours"); `shaders/wgsl/giTrace.ts` holds the three
compute passes; the cel fragment reads it through the `celGi` include. It is the
answer to "what would Lumen do here", and the answer is **not a port of
Lumen**, for three reasons that decided the whole shape of it:

- **There is no ray-tracing hardware in a browser**, and the phones this game
  installs onto run desktop GPU work at ~2.4x the cost (`FINDINGS.md` 43).
- **Lumen's artefacts are the ones this look forbids.** Per-frame random rays
  accumulated over time are light that CRAWLS while it converges — a clock you
  can see — and a continuous per-pixel indirect term reads as another game's
  renderer.
- **What makes Lumen affordable is a scene the GPU can trace that is far cheaper
  than the one it draws — and this game already has one.** Every surface a
  round can stop on is a box in `colliderBoxes` or the heightfield, which is
  what `RayWorld` answers every ray on the CPU off. The trace is that query
  ported to WGSL: the same 8 m uniform grid, the same oriented-box slab test
  (`RayWorld.boxCast` to the letter, far face and all), the same floor. Nothing
  mesh-shaped is ever traced, and the volume's idea of where the walls are is
  the game's.

### What it is

A grid of probes `columns` x `columns` across (a camera-centred WINDOW that
scrolls with the eye, 192 m on `high` and on every map whatever its size) and
`layers` up from the GROUND — a probe stands `(k + 0.5) * layerHeight` above
its own column's floor, so a hillside and a harbour spend the same probes on the
air people stand in. Each probe holds the light arriving there as **order-1
spherical harmonics with the colour in the constant band and the DIRECTION in
the linear band of luminance alone**: all a banded surface can show, and half
the storage of three linear bands. Seven 3D textures carry it to the fragment:
irradiance (with the column's floor in alpha), direction (with the probe's
validity in w), an aux of sun and sky visibility, and four of point-light
visibility.

**The window is addressed TOROIDALLY** — world column `c` lives in texel
`c mod columns` — and the sampler REPEATS on both horizontal axes, so the
hardware's own trilinear filter is correct across the seam and scrolling costs
nothing but a uniform. The pair of columns either side of the window's own edge
are the newest and the oldest and are never read: the outer `edgeFade` of the
window ramps back to the flat path first.

**What is stored is premultiplied by each probe's validity** — 0 for a probe
buried in a wall that the trace could not move out of, or one not yet traced
for the column it now stands for — so dividing by the filtered weight averages
only the valid probes among the eight. That is what keeps a buried probe from
printing a dark halo on the face of the wall it is buried in, with no second
fetch and no mask.

### The three passes

- **trace** — one WORKGROUP per probe, one thread per ray, re-tracing a rolling
  slice of the window every frame (`probesPerFrame`). A ray finds what it hits;
  the hit is lit by the sun (a shadow ray), by ONE of the steady fixtures that
  reach it (see below), and by the volume itself at that point — last frame's
  answer, which is what makes the bounce multi-bounce. A ray that escapes takes
  the sky: the map's flat ambient as a uniform dome plus its sky fill as a lobe
  from overhead, normalised so a surface facing straight up under an open sky
  receives exactly what the flat path gives it. The workgroup reduces its rays
  to the probe's harmonics.
- **compose** — one thread per probe, every frame: the probe's history plus
  the FLAMES and the FAST layer, out to the textures.
- **vis** — one thread per probe, every frame: which lights holding a slot
  each probe can see.

Three rather than one because a WebGPU stage may write at most four storage
textures (compose writes three, vis four) and because trace's shape — a probe
per workgroup — is the wrong one for the other two.

### Why it holds still, and why the blend is 1

**Every probe is traced with the SAME ray set every time** — a fixed spherical
Fibonacci set, where DDGI rotates its rays randomly per frame. So a re-trace of
an unchanged scene returns the same answer, and there is no noise for a history
to average. `CONFIG.gi.blend` is therefore **1**, and the history exists only as
the state buffer the compose reads. It was 0.25 first, DDGI-style, and what that
bought was slowness rather than smoothness: a probe is re-traced once per
sweep, so three sweeps in it was still 42% short, measured as **5-13% of a
FROZEN frame's pixels still moving, by up to 52/255**, several seconds after a
map had "converged". At 1 the only thing left moving is the multi-bounce
iteration, which shrinks by the albedo every sweep. Measured on a frozen frame
with the GI-off control byte-identical: Hollowmere 0.005% of pixels at 1/255;
Sarab 0.08% at up to 13/255 four seconds in, and **0.0075% at 1/255** ten
seconds later. That residue is a half-float settling, not a cycle.

**The rolling cursor walks a PERMUTATION of the window** (`* 7919 mod total`,
coprime to every tier's probe count), because in order a change in the light —
a pane broken, a lamp lit — reaches the picture as a line sweeping across the
map. Scattered, it arrives as a dissolve of 2 m probes over a sweep.

### Three layers, split by how FAST a light changes

A light that changes faster than a sweep would be averaged into nothing by the
rolling trace — which at blend 1 means it would reach the picture as whatever
it was doing when each probe happened to be traced: a muzzle flash frozen into
a scatter of probes for a second. So lights are split by RATE, and by whether
anything but their brightness changes, never by kind:

- **Slow** — the sun, the sky, and every steady fixture (`RoomLight.fast`
  false) at its BASE intensity. Traced on the rolling budget.
- **Flames** — the FLICKER of the steady fires within `flickerReach` of the
  eye, as the difference from their base (which the slow layer already
  carries). Traced once per probe and kept, below.
- **Fast** — every transient pulse (muzzle flashes, blasts), every carried
  light (the kit bench) and anything registered with
  `LightingSystem.add(..., fast = true)`. Re-bounced from scratch every frame in
  compose and never remembered, so the bounce rises and dies exactly with the
  light's own envelope. Clustered (`fastCluster`), so a spreading fire costs
  one fast light however many emitters it has, and capped (`fastLights`).

**A thrown fire needs nothing new here**: register its emitters `fast` and
they bounce. A flash is the world answering a shot, not motion that drives
itself, so it passes the look's rule where a crawl does not.

### A flame's bounce is kept, and only its brightness moves

**A hearth stands still and so do the walls round it, so where its bounce lands
is a constant and the flicker is one number.** The bounce is LINEAR in the
light's colour and the ray set is fixed, so tracing it again every frame
returned the same answer times a scalar. Each flame near the eye therefore holds
a CHANNEL (`GiVolume.assignFlames`, `GI_FLAMES` of them), and compose traces a
probe's bounce off it once, at the fire's colour, keeps it in a buffer
(`gi-flames`, six half floats a channel a probe) and adds it every frame scaled
by `intensity - baseIntensity`. What makes it trace again:

- **the probe**: its record is another column's, because the window scrolled.
  Never seen near a fire in play, since a fire's reach ends well inside the
  window;
- **the fire**: moved, re-ranged or re-coloured, or its channel given to
  another. A channel outlives the walk away from its fire until a newcomer needs
  it, so walking back traces nothing;
- **a HULL inside the fire's reach** that is not where it was (`hullsNear`, to a
  tenth of a metre): the one thing the trace meets that is not the map's. A
  hull driving past a fire costs what every flame cost every frame before, and
  a parked one nothing. **A new MOVING thing in the trace owes that sum a line**,
  or its shadow in a flame's bounce stays where it first stood. A pane owes
  nothing: light goes through it, so it is in no trace.

**A dirty bit clears the channel in EVERY probe, in reach or out of it**, which
is what lets a probe that had no answer yet that frame trace it on the frame it
gets one, and what makes a fresh buffer need no clear.

**Flames are not clustered.** `fastCluster` merges a spreading fire's emitters
into one light standing between them; done to flames it stood the manor's two
hearths, one above the other 3.6 m apart, in the floor between them, and lit
neither room right. Kept bounces cost nothing to hold apart.

Checked on frozen flicker: kept against traced every frame, equal to half-float
rounding at six fires on three maps, and exactly so after a hull had driven past
and left and after a walk out of reach and back (with the hull sum stubbed out
the same comparison reads 0.01). GPU at the busiest fires of Greyfen, Hollowmere
and Cinderhaven, the RTX box, 1920x1080: compose 1.2-1.4 ms -> 0.02 (high),
0.8-1.0 -> 0.01 (low); frame time about -0.8 ms. The buffer is 11 MB on high and
4 on low.

### Point lights that stop at walls, and why a channel follows a LIGHT

The cel shader's point lights ignored everything between them and a surface;
`giPointVis` multiplies each by the volume's answer to "can this light see
here". **The answer is kept per CHANNEL, and a channel belongs to a light for
as long as it holds a slot** (`GiVolume.assignChannels`; the shader reads
`giSlotChannel` to find it). Per SLOT it was 0.85 ms of GPU on Coldharbour,
because `LightingSystem` orders its slots transients first — one muzzle flash
shifts every lantern down a slot, and every slot's answer had to be re-traced
every frame. Per channel, a lantern is traced once, on the frame it wins a
slot; a light is re-traced only when it is new or has MOVED (a carried lamp,
every frame it walks), and a probe re-traces every channel only when its own
position is new. Each probe keeps its mask in a buffer between frames for that.

A visibility ray stops `lightClearance` short of the light, because fixtures
stand IN their own props — a fire drum's flame is inside the drum's collider,
and a ray that found the prop would black out the light it belongs to.

**It is RIGHT that a light inside a solid lights nothing.** The first staged
test of this put a blast at a point that turned out to be inside a collider:
GI-off lit the chapel and every headstone through it, GI-high lit nothing, and
it read as a bug for exactly as long as it took to test the point. Re-staged in
open air, verified outside every box and in view of the camera, the two agree
everywhere but where something genuinely stands between.

### The steady fixtures: one per hit, not all of them

A bounce ray landing near several lanterns lights its hit with ONE of the ones
that reach it, chosen by the ray's own index and weighted by how many there
were — one visibility ray per hit however dense the village. It is a function
of the ray and nothing else, so the average over a probe's rays is the same
every update and the fixed point survives.

### How it reaches the frame

Where the volume has an answer it REPLACES the flat ambient and the sky fill
rather than adding to them — those were always a stand-in for exactly this
light. **Its LUMINANCE is banded and its HUE is not** (`giBandOpen`, steps of the
unoccluded sky's own brightness, allowed past it up to `bandSpan` so a sunlit
wall's bounce steps up rather than clipping), which is what lets colour bleed
exist in a cel frame without a smooth wash. The map's flat ambient survives
underneath as a FLOOR (`floor`, the painter's "how black does the unlit side
go"), and the baked vertex AO is kept at a share (`aoKeep`) for occlusion finer
than the volume's spacing. Every pixel reads the volume stepped half a spacing
along its TRUE facet normal, for the shadow offset's reason.

**Past the shadow map's own window, the probes' sun test takes over**
(`giFarShadow`) rather than the ground going fully lit — coarse, one answer per
probe, but cut hard with a narrow step so what reads at that range is a
shadow's shape rather than a lattice, and blended over the map's own edge ramp.
It only reaches where the volume is wider than the shadow window, which is the
small maps (110-140 m windows against 192 m); on the big ones the window is the
wider of the two and it does nothing.

### With bounce light off, a closed room is still dark

**`off` carries no light and still says what a point can SEE**
(`CONFIG.gi.rooms`, `giExtra.z`). It was the volume taken out whole, and what
that put back was the map's flat ambient in every closed room and every lantern
through its wall — sight into the rooms the other rungs keep dark, which is the
reason `Shadows` has no `off`. So `off` runs `low`'s grid with the trace
stopping at whether a ray hit (`radiance`'s early return, no steady or fast
lights chosen), and the shader keeps its flat pair and dims it by the share of
the sky the probes see (`giRoomShare`; the probes' validity rides the aux blue,
dividing out the buried ones as `giIrradiance` does). A lamp's channel is
fetched only by a pixel in that lamp's reach (`giLampVis`), so a pixel no lamp
reaches pays two fetches for the whole term.

**It is asked of every surface that reads the volume, bodies included, and that
is why it is not the baked vertex AO.** The AO is the world's alone and a body
reads 1, so a room darkened by it stands its enemy up lit against a black wall.

Medians of a frame (0-255) with shadows `low`:

| spot | `low` | `off`, as it was | `off` |
| --- | --- | --- | --- |
| a dark cottage, Hollowmere | 19 | 58 | 21 |
| the tavern, Hollowmere | 54 | 83 | 50 |
| a passage, Sarab | 15 | 31 | 22 |
| the square, Hollowmere | 69 | 68 | 67 |

GPU, the RTX box, 3840x2160, clocks up: `off` is +0.17 ms (the square) and
+0.27 (the tavern) over the volume taken out, where `low` is +1.33 and +1.69.
About 0.1 of it is the passes and does not shrink with the resolution. **No
phone has read it** (`FINDINGS.md` 44).

### Its GPU half, ours

Since `BABYLON_EXIT.md` X5.1b the passes, the buffers and the textures are our
renderer's (`render/GiCompute.ts`), Babylon's `ComputeShader`, `StorageBuffer`
and `RawTexture3D` ported exactly: **Babylon made no compute pipeline and
dispatched nothing from then**, in any state. `GiVolume` kept its CPU
half line for line; what changed is where its decisions are RECORDED.

- **Five pipelines, asked at construction** (`PipelineCache.compute`, layout
  `"auto"`): the trace and compose at each tier and the visibility pass once,
  declared on `Game.roundPipelines` as "the irradiance volume", so the
  building card waits for them and a tier changed in a round compiles
  nothing. They are the readiness gate `update` asks (`GiCompute.isReady`),
  where it asked Babylon's `isReady`; the modules are the source as written
  (Babylon's processor reflowed the text and prepended two comment lines; the
  tokens were always the source's).
- **Babylon's resources, descriptor for descriptor** (the flames' buffer is
  the game's own, on the same descriptor): six buffers of
  `StorageBuffer`'s sizes and usage (140), written by the same `writeBuffer`s
  at the same offsets; seven `3d` textures of one mip and usage 15 (`COPY_SRC`
  kept, so a probe reads them back), each with ONE view of the descriptor
  Babylon's hardware texture made both of its views with — the compute's
  storage view and the frame's sampled view are one object — and the frame's
  sampler is the descriptor Babylon's cache made for the seven. The bind
  groups are at Babylon's binding numbers in its entry order, each buffer
  bound whole.
- **The frame binds the seven as ITS OWN** (`OwnTexture`, `fillFrameTextures`),
  no longer through `hostTexture`: the same seven objects for the volume's
  life, their view rewritten in place by a tier change, so nothing is walked.
- **The cloud field is the one thing in it another system owns** (`Sky`'s),
  and since `BABYLON_EXIT.md` X5.4d it is OUR renderer's texture
  (`TextureMaker`), bound with its own view and sampler — the descriptor
  Babylon's cache made for it (clamped, linear, anisotropy 4), which is what
  the host's bind handed over until then: through the host (`hostTexture`,
  `FrameHost.bind`, items 7 and 8) with the HOST's sampler, always, the
  owner's decision of 2026-11-07. Babylon's
  compute bind took a sampler off the internal texture's cached fields, which
  only a Babylon bind fills (the light shafts in a round until X5.2c2 made them
  ours, bound through the host too; the map editor's build's materials until
  X5.3c), so with the
  shafts off from boot it had been repeat/nearest at anisotropy 1; X5.1a
  measured no byte of the trace move between the two.
- **The dispatch is ARMED in `update` and RECORDED by a late prepare**
  (`Renderer.onFrame(…, true)`, pushed in `GiCompute`'s constructor): three
  compute passes into the host's prepare encoder, which the host submits
  ahead of every pass of its own — so the main pass and the glow's mask read
  this frame's compose, as they did with Babylon's dispatch on its render
  encoder. (No Babylon pass reads the volume: no Babylon material draws in any
  state since X5.3c, and none is bound to it since X5.3d.) **The reflection bake reads the
  PREVIOUS frame's, and that rests on REGISTRATION order alone**: the late
  list runs in push order, and `ProbeBake` pushes in its constructor, which
  `Game` runs before `GiVolume`'s. A construction order changed, or the bake
  hooked again after the volume, reverses it with no error.
- **Only a frame `update` armed records anything**, so a frame whose `update`
  did not run (the harness's hold; a warm-up vantage until X5.4c) dispatches nothing. **And
  the converse is an ERROR**: `Renderer.begin` runs no prepare on a frame with
  nothing of ours active, while `update` has already moved its cursor, its
  warm frames and its dirty channels for the slice — so an armed dispatch
  still unrecorded at the frame's end is dropped and THROWN in a dev build
  (logged once in production), never a slice skipped in silence. X5.1a
  measured that frame never happening, in every state.
- **A clear of the history lands where Babylon's did**: one asked before a
  dispatch is armed is recorded ahead of it, one asked after it behind it, and
  on a frame that dispatches nothing at that frame's prepare.
- **Nothing is destroyed at the call.** `setMap`, `setQuality` and
  `clearMap` replace resources mid-frame (and so did `worldMoved`, the map
  editor's drag's, until X5.3d), and a dispatch armed before a door
  records on what stood when it was armed, so every retired buffer and texture
  is destroyed after the frame's submit (`FrameHost.afterSubmit`, the engine's
  end of frame), as Babylon deferred its own; an immediate `destroy()` fails
  the whole command buffer.
- **A lost device is not survived in place**, as for every draw of ours
  (`FINDINGS.md` 74): Babylon's `_rebuildComputeEffects` rebuilt its three; ours
  are made once, and a loss reloads the page (`docs/game.md`, "A lost device").

### What it costs

**No draw call.** Everything is compute plus three fetches (four more with
occlusion) in a fragment that already runs; `drawCalls` is unchanged. Measured
uncapped on the RTX box at the menu vantages, GPU time is:

| map | high | low |
| --- | --- | --- |
| Coldharbour | ~0.05-0.55 ms | |
| Hollowmere (21 lanterns) | ~0.4-0.7 ms | ~0.34 ms |
| Cinderhaven | ~0.1 ms | |
| Hollowmere under fire (4 guns, a blast a second, a fire) | +0.3 ms | |

The ranges are the box's own run-to-run floor, which moves by tenths of a
millisecond at these frame rates. The first version cost 4-5 ms, and the three
levers that took it down are the three sections above: the channels, one
fixture per hit, and the terrain march's two exits (a flat map is one plane in
closed form; a ray climbing above the map's highest ground stops). The CPU side
is the `gi` profiler phase, 0.08-0.14 ms. **Nothing here is measured on a
phone**, which is why a coarse pointer defaults to `low` — `FINDINGS.md` 44.

### Contracts that reach outside it

- **Seven textures and six uniforms in every cel draw's FRAME, bound always**
  (`GI_SAMPLER_NAMES`, `GI_UNIFORM_NAMES`). `GiVolume` publishes a real set in
  its constructor and keeps one published whatever the setting; OUR renderer's
  frame reads it (`fillFrame`, `fillFrameTextures`) — our own textures since
  X5.1b, the GPU half's. No Babylon cel material is bound to it: the map
  editor's build drew its world with Babylon's and held every one at GI `off`
  (`CelMaterialFactory.babylonGi`, seven single texels of Babylon's own, by the
  owner's decision of 2026-11-07, X5.1b's row 1), and that set went at
  `BABYLON_EXIT.md` X5.3d. Grass and water do not declare them and keep the
  flat path.
- **`GameMap.colliderAlbedo` stays parallel to `colliderBoxes`** —
  `MapBuilder.collider` is the one place either grows. It is client-only: the collision bake, the
  server and `npm run parity` have never heard of it.
- **`update` runs from `tick`, in every state, after `lighting.update`** — so
  the volume converges behind the loading card rather than fading in across a
  spawn, and its channels are that frame's slots.
- **The trace sees what a ROUND sees minus what light passes**: a porous box
  (a fence's run, glass) is left out; a hull is in, rewritten every frame.

## The ink: one pass, over depth the frame already wrote

`shaders/CelInk.ts` owns the argument, the mechanism and the measurements; this
is the part a reader of this file must not violate.

**It only ever DARKENS.** `mix(scene, scene * tint, edge)` with `tint < 1`, so
no pixel leaves the pass brighter than it arrived. That is what makes it safe to
lay over a finished frame with the glow already composited into it, and it is
worth keeping true: it was checked rather than assumed, at seven frozen vantages
across two maps, and came back **0 brighter channels of 6.2 M per frame**. If a
halo ever appears to come through a wall, this pass is not where it came from —
a bloom spreads by blurring after its depth test, and the light shafts add
light along a ray they have already bounded at the frame's own depth.

**It runs FIRST in the post chain and that ordering is load-bearing.** It is
part of the picture, not a grade over one: FXAA behind it antialiases the lines
(they come off a depth buffer, which has no antialiasing of its own), and the
shafts, the smear and the grain all land on top of inked geometry rather than
under it. Since `BABYLON_EXIT.md` X5.2d it is the FIRST STAGE of our post chain
(`render/PostChain.ts`, the host's list order, which `Game` assembles), reading
the frame the scene drew; FXAA, the shafts, the smear and the grain follow it
(X5.2c1, X5.2c2), and no Babylon `PostProcess` stands on the camera.

**The pass is ours, ported AS COMPILED** (`shaders/wgsl/celInk.ts`): the
`postprocess` vertex stage with the ink's whole `LeftOver` block and the
fragment — the glow's compose spliced in ahead of it — character for character
the text Babylon's processor handed the parent's device, its 112-byte block
filled as its `onApply` filled it (`CelInk.fill`, `glowIntensity` in `grain`'s
fourth float), the frame read NEAREST through our sampler at Babylon's
descriptor, its depth by `textureLoad`, the glow's mask and two blurred targets
through the host's own view and sampler. The source's comments, which the
compiled text keeps none of, are kept verbatim in `CelInk.ts`.

**It needs no normal buffer, and the reason is worth knowing before anyone adds
one.** A `GeometryBufferRenderer` re-renders the map — the wall the light
shafts and `MotionBlur` both hit and both wrote down. It is not needed because under a
perspective projection `1/z` is LINEAR in screen space across any plane, so the
centre texel against what its two neighbours predict for it is exactly zero on a
flat surface at any angle, a floor seen edge-on included, and large at a corner.
That is the crease term; the silhouette term is a plain relative depth step.
Both are dimensionless, so one threshold holds at every range and no map states
its own.

**THE NIB IS A FUNCTION OF DISTANCE, AND THAT IS THE OTHER READING THE FOG FADE
COULD NOT GIVE.** A line one texel wide everywhere is the one thing a pen never
draws: it gives the palm grove at 300 m exactly the weight of the crate at 5, so
a dense frame arrives with no hierarchy in it. Darkness and weight are not one
reading — a thin black line comes FORWARD and a thick pale one does not — which
is why `ink.width` sits beside `fadeBand` rather than instead of it: the fade
takes a distant line's darkness, the nib takes its weight, and aerial
perspective in ink is the two together.

The curve has **two sides**, because the near end is the viewmodel's: fine at
the lens, bold at `width.from`, tapering to fine again by `width.to`. The inward
half is the same argument `ink.near` already makes about DARKNESS spent on
WIDTH — at arm's length the parts are smaller than the pen, and a full nib on a
trigger guard is a smudge — and the weapon wants both halves. The outward taper
is on `sqrt` so most of the thinning happens in the first few metres, where
perspective does most of its own, but nowhere near the `1/z` that a constant
WORLD thickness would give: that is the inverted hull this pass replaced, and it
vanished at range. `width.to` is an absolute distance and deliberately not a
share of the map's fog band, because what it describes is the near FIELD — tying
it to the band would leave Sarab's foreground bold for two hundred metres and
Hollowmere's fine at forty. Widths are stated at `width.rows` rows and scale
with the frame's own, because a stroke is a fraction of the PICTURE and not a
count of pixels.

**Width is bought with a SECOND RING, and both rings are divided by their own
radius.** The pass takes the depth cross at one texel and at two; the inner one
carries a stroke up to a texel wide and LIGHTENS below that rather than
vanishing, which is the honest reading of a sub-texel line and is what stops
distant clutter matting into a tangle of full-strength hairlines, and the outer
one is the flank and arrives only once the core is full — so a stroke has a dark
centre and a softer edge, which one ring could never give. The nib is therefore
clamped at 3 texels, which is the reach of two rings. **The division by radius is
what lets ONE pair of thresholds serve both**: over a sloped surface a depth
difference grows in proportion to the step taken across it, and a slope break's
second difference does the same, so without it the outer ring reads a grazing
floor as a silhouette and every dune is a contour. What the division costs is
sensitivity at a WEAK edge on the outer ring, and that cost is the feature — a
weak edge keeps the inner ring alone and stays a hairline while a strong one
carries the whole nib, so a stroke varies in width along its length with what it
is describing. That is pressure, arrived at rather than painted on.

**A CONTOUR and a CREASE are no longer spent identically.** The pass has always
measured them separately — a depth STEP against a depth BEND — and drew both at
one weight, which is what a machine does: a draughtsman lays the outer contour
down first and heaviest and draws the interior detail finer and lighter under
it. `ink.creaseStroke` is that split, in darkness and in width, and it costs
nothing because both numbers were already in hand. Two smaller terms finish the
hand: `ink.pressure` is what the faintest line keeps of a strong one's darkness,
ramped over the threshold to five times it so the variation runs ALONG a stroke
rather than sitting at its ends; and `ink.wobble` nudges the whole sample cross
by a two-octave field under a texel wide, so a long straight edge is no longer
exactly straight. **The wobble is anchored in SCREEN space and that is a
compromise stated rather than hidden** — a surface-anchored field wants the world
position reconstructed per pixel, and would swim over every bot that walks
anyway. At this amplitude it reads as a line that wavers; turning either number
up finds the shower door quickly.

**It owes the fog and gets it exactly**, over the MAP's band — so `Game` pushes
`applyEnvironment` at it on every environment change, including the viewer's work light.

**…AND A DEPTH BUFFER DOES NOT HOLD A DISTANCE, WHICH IS WHAT "EXACTLY" COSTS.**
A linearised depth texel is z along the camera's FORWARD AXIS; the cel shader
fogs against `length(vPosW - camPos)`, the radial distance to the eye. The two
agree down the middle of the frame and diverge as `1/cos(theta)` toward its
edges, so the three terms in this pass that ask how far away a thing IS — the
fade, the nib and `ink.near` — scale view-z by the frustum ray through the pixel
(`tanHalfFov`, read off the live camera every frame because `fov` moves with the
ADS zoom and the sight). **The ring tests keep view-z and must**: the crease term
rests on `1/z` being linear in screen space, which is a fact about the projection
and not about distance.

**This is a bug that hides from whoever goes looking for it**, and it is worth
knowing the shape rather than the arithmetic. It appears only on the FLANKS of a
wide frame — at the hip fov on a 21:9 panel the horizontal edge is 50.9° off-axis
(the ray is 1.58 long, against 1.17 a quarter of the way in), so a tree the fog
has fully dissolved at 78 m reported 49 m to this pass and kept **0.78 of its
ink** and a near-bold nib: line work standing in front of fog
that had already taken away what it outlined. Turning to face it walks theta back
to zero and takes the symptom with it. **Anything else that reads the frame's
depth (`FrameTargets.depth`) and wants a DISTANCE owes the same conversion** — `MotionBlur` already builds the
same ray for its reprojection.

**Two things stand in for the hull's per-mesh control, and NEITHER is a flag.**
An emissive part was excluded from the hull by `noOutline`, and an inked
emissive is swallowed glow; the ink masks it out with the glow's MASK
(`GlowPass.mask`) instead, which is full-resolution and emissive-only —
sharp, because the blur reads a downsample of it and never writes back, and
already depth-tested against this frame, so a lamp behind a wall
does not protect the wall. The weapon wore a hand-set 0.004 m hull because a
full-weight line on parts that small swallows it in black; what replaces that is
`ink.near`, a DEPTH band — the gun is 0.3-0.5 m out and a body cannot get within
about 0.4 m of world geometry, so distance names the viewmodel with no per-mesh
data at all. That is the one place the analysis that took colour out of the
merge key said an ink-id attachment would be needed, and it is not.

**The frame's ALPHA CHANNEL is translucent coverage, and that is a rule the
whole renderer keeps rather than one this pass owns.** A depth buffer cannot say
that smoke got between the pass and the geometry it is drawing an edge off:
nothing alpha-blended writes depth, and the capture markers must not
(`disableDepthWrite` — a marker may never hide what it marks), so an edge
derived from the bodies behind a plume was painted over the plume at full
strength and read as ink floating in FRONT of the effect. The channel nothing
was using carries the answer. Everything opaque writes **0** into it —
`CelShader`'s `opaqueAlpha` uniform, and a literal 0 in `wgsl/grass.ts` and
`wgsl/water.ts` — a pixel of sky holds **1** (the sky's literal, and the clear on a
frame with no map, `applyClearColor`), and every alpha-blended draw
accumulates into it with no help at all, because Babylon's `ALPHA_COMBINE`
blends the alpha channel as (ONE, ONE). The pass then does `edge *= 1 -
saturate(a)` and writes 1 back out. **So it costs no pass, no target and not
even a texture read**: it is the fourth channel of the sample the shader already
took, and nothing downstream ever sees it.

Four things share that channel and each was checked in the tree rather than
assumed. The glow composes AFTER the ink, inside the ink's own pass, and
writes no alpha of its own, so a bloom cannot claim coverage it does not have. An ADDITIVE
effect leaves the channel alone and should — a flare adds light rather than
hiding what is behind it. The GLAZING writes its Fresnel alpha, so ink behind a
window is attenuated by how opaque the window is, which is what you want and is
visible on Coldharbour's parked cars. And a REFLECTION PROBE wants the OPPOSITE
value out of the same line, because in a cube that channel is the bake's own
coverage mask — the thing `city.a` and `cube.a` read to tell the city from the
sky above it. That is the whole reason `opaqueAlpha` is a uniform rather than a
constant: the bake holds 1 in a frame of its own
(`CelMaterialFactory.fillBakeFrame`) while every material the frame draws holds
the frame's 0 — Babylon's bake, until X3.7c, flipped it on the materials for
the length of a bake, on the hooks that lent the bake the probe's eye. Get that flip wrong
and the cube comes back alpha 0 everywhere and every pane reflects nothing but
sky.

**The EMISSIVE palette is the one deliberate exception**
(`shaders/wgsl/emissiveWorld.ts` hardcodes **1** in both passes) — do not "fix"
it onto `opaqueAlpha`. (Its third pass, the glow's mask under `GLOW_MASK`,
writes the bloom's alpha, `glowColor.a`, which is not coverage: the mask is not
the frame.)

**One opaque thing writes something between, and means it**: a billow of smoke on a map
that paints its smoke (`EnvironmentSpec.smoke`), once it has risen cold against the cloud.
Its line is to go as its contrast does, and the ink yields to this channel, so it writes how
far (`wgsl/blast.ts`, `gone`). It is in no bake, and nothing but `CelInk` reads the frame's.

**It inks the terrain, the grass, the water and the debris, none of which the
hull touched, and that is kept.** Every blade of grass writes depth, so every
blade is a silhouette; what it reads as is denser, darker grass. A judgement,
not an accident — and `noInk` is deliberately absent from those meshes so the
flag does not claim otherwise.

## The smear, and the one thing in the frame that must not take it

`shaders/MotionBlur.ts` owns the argument; this is what a reader of this file
must not violate.

**The pass is a ROTATION reprojection and that is exact at every depth**, which
is what buys a camera blur with no velocity buffer and no second pass over the
map: a look that turns moves a pixel's ray the same way whatever it hit, so
where a pixel was last frame is a function of its screen position alone.
Translation is depth-dependent and is therefore simply absent — strafing past a
wall does not smear it.

**THE WEAPON IS THE ONE PLACE THAT BREAKS DOWN, AND IT IS NOT A CORNER CASE —
IT IS A THIRD OF THE FRAME.** The viewmodel hangs off the camera, so a
rotation moves every world pixel and moves the gun by exactly nothing; the
shift the pass computes is right for everything except the object filling the
bottom of the screen, and a smeared gun reads as a dirty lens rather than as
motion.

**It is named by DEPTH, which is `ink.near`'s argument spent a second time.**
The viewmodel is drawn between 0.05 m and 1.39 m of the lens — measured, hip
pose, every gun in the kit, the sniper's muzzle the deepest — and a body cannot
get its eye much inside half a metre of world geometry, so a band in metres
(`motionBlur.nearSharp`/`nearFull`) separates them with no per-mesh data at
all. What that band costs is stated rather than hidden: world geometry inside
`nearFull` is held sharp too, which at an ordinary horizon view is a strip at
the very bottom of the frame that the weapon is standing in anyway, and at a
steep look down reads as focus rather than as a fault.

**It is TWO uses of that band and the second is what finishes the job.** Masking
the shift keeps the weapon's own pixels sharp and says nothing about the world
pixels BESIDE it, which gather backwards along the smear, land on the gun, and
drag its colour out across the scene — the same complaint one pixel over. So
every tap carries the same weight and the accumulation is normalised by what it
kept. The centre tap is unconditional, so a run of rejected taps degrades to
the sharp pixel rather than to a hole.

**The RADIAL mask that used to do this job was backwards for it**, and that is
worth knowing before anyone widens it again: the weapon sits low and to the
RIGHT, which is where a radial falloff blurs hardest, so the most smeared thing
in the frame was the one thing in it that never moves — while the sharp core it
bought was spent on the middle distance, which is where the smear is the whole
effect. It is still there and still about the EYE, which tracks where the eye
is pointed;
it is simply narrower now (0.2/0.75, from 0.35/0.85).

**Measured**: at 1280x720 the whole pass does not separate from a straight copy
on a 4070 Ti SUPER, so the arms were run at a hardware scaling of 0.3 —
4266x2400, nine times the pixels — with a `readPixels` sync closing each block
and the arms interleaved A B A B. Settled blocks: **masked 3.96 / 3.80 / 3.80
ms, radial 3.81 / 3.72 / 3.73 ms, no blur at all 3.76 ms** — about 0.07 ms of
difference over ten megapixels, which is ~0.007 ms at 720p, against a first
block that came in 1.3 ms high. The structural reason it is that small is that
the band pays for itself: it adds one depth load per pixel and one per tap, and
it takes the sample loop away entirely from the weapon and from the sharp core,
whose shift it has already driven under half a texel.

**The pass is a stage of OUR post chain** (`render/PostChain.ts`, X5.2c2): its
program as Babylon compiled it (`shaders/wgsl/motionBlur.ts`), its block filled
as its `onApply` filled it — the `mat3x3f` written as three vec4 columns, the
repack Babylon's uniform buffer did — and its HISTORY still the CPU's previous
basis, not a texture; off is a stage the host does not open.

**The depth image is SHARED and its owner is our renderer** — the frame's own
depth (`render/FrameTargets.ts`, `FrameTargets.depth`, `BABYLON_EXIT.md`
X5.4e), read where it lies by the ink, the shafts, this pass and the grade. It
is the depth the MAIN pass draws (and the glow's mask borrows); until X5.4e it
was `shaders/FrameDepth.ts`' capture of the frame target's depth (`PostPasses`'
frame, the camera's `outputRenderTarget`, X5.2d; the ink's input before it) —
so a pass that samples it must stay downstream of the main pass, which every
stage of the chain is.

## The wind, and the one thing in the world that moves

The world is merged and frozen because it is static, and that is exactly what
made a valley of fourteen hundred trees read as a photograph of a jungle. The
**red channel** is what moves it: how much of `CONFIG.wind.foliage.travel` a
vertex is entitled to, spent in the cel shader's vertex stage as a lateral
displacement along a travelling gust. `world/sway.ts` owns what the number
means, `world/vertexShading.ts` writes it, and the neutral value is the disabled
attrib's 0 — so every rig, the viewmodel, every grenade and every effect mesh
stands perfectly still in a gale without carrying a byte. That is the alpha
channel's trick a third time, and it is why the shader needs no define, no
branch it would not have taken anyway and no fifth cache variant.

**One wind, two layers, and the direction is what makes them one.**
`CONFIG.wind` used to be three fields inside `CONFIG.grass` with a single
reader, which was fine while grass was the only thing in the valley that moved
— and is the whole problem the moment anything else does, because a field
leaning one way under a canopy leaning another is two animations rather than a
breeze. So the bearing is shared and the amplitudes and speeds are not: mass
sets frequency, and a fern answers a gust in a second where a crown of leaf
takes three.

**The weight is a ramp in height above the GROUND, and it is that rather than a
per-part anchor because nothing downstream of the merge knows where the bough
was.** By the time a vertex attribute can be written, `mergeByMaterial` and
`BlockMerge` have collapsed a tree into a colour and forty-eight metres of
forest into one mesh — there is no prop, no part and no local frame left, only a
world position and the terrain under it. A positional ramp is the one function
of that which is *continuous* across everything marked, so a frond and the leaf
plate beside it — in different merge groups, weighted from where they are rather
than from what they belong to — agree at the join and there is no seam. It is
the same argument the occlusion estimate makes, on the same buffer.

**Where marked meets unmarked there IS a step, and that is what makes the choice
of what to mark a geometric argument rather than a taste one.** A marked mesh
moves and its unmarked neighbour does not, so a mark is only safe where the join
is buried or the ramp is near its foot: a canopy plate is centred on the trunk
axis and metres across, so 0.29 m of drift is spent inside its own overlap of
the bole, and a fern blade leaves its crown at 0.42 m where the ramp has given
it four centimetres, against a crown 0.3 m across. Marking something whose join
is neither is what tears.

**What sways is leaf, and what does not is the column holding it up.** A
tree's leaf leans; its trunk and buttresses do not. The trunk is left out
because a long thing lying ALONG the ramp would *bend*, and a bending column is
the one shape a vertex ramp cannot draw honestly. Fern blades and their tips are
the understory layer, at half the travel — that is the layer the player walks
through, and the one place a sway big enough to notice is also big enough to
read as the world sliding; its two numbers are set against the grass beside it
rather than in the abstract, so a fern tip moves about 0.09 m where a blade of
grass moves 0.16.

**Cloth is the ramp's inverse case, and the ramp LOSES it.** Everything above is
planted at the bottom and free at the top, which is the shape the ramp draws:
weight rises with height, so a root is still and a tip travels. A drape over a
parapet and a rag on a compound wall are fixed at the TOP and free everywhere
else, so the same ramp hands a hung sheet its largest travel at the one edge
that is nailed down and its smallest at the hem that should be swinging. There
is no setting that fixes this. The weight is written by a bake that runs after
`BlockMerge` — by which point a whole block's washing is one mesh with no drape
tops in it any more — off the one quantity that bake has, which is height above
the terrain. `FINDINGS.md` 33 carries what a hanging ramp would take.

**So the layer is tuned so the inversion cannot be SEEN, and the geometry
carries the effect instead.** `reach` at 5 m spans the heights cloth is hung at,
so a drape gets a real gradient down its own length (a one-storey parapet's head
travels 1.5x its hem, which reads as shear rather than as sliding), and `amount`
at 0.28 caps the largest travel anywhere in the layer at 0.095 m — pinned to the
0.08 the coping above every drape oversails its wall by, so a head that never
travels further than the oversail can never emerge from under it whatever the
wind's bearing does relative to that wall. Cloth that breathes rather than
swings, which is the honest reading of a sheet in a steady wind and the one an
amplitude this small can be held to.

**What makes it read as cloth is the four boxes, and the argument is the one mud
brick already makes.** These surfaces carry no texture, so silhouette is the
whole of what a material is — and a sheet drawn as a single box is a slab with a
level hem, one flat face and a constant thickness, which on this layer also
translates rigidly because every vertex on one box gets very nearly one weight.
`kit/desert/shared.ts`'s `drape` is a rolled head and three strips under it
differing in width, drop, proudness and hang, so the hem is ragged, the folds
band the light differently and the assembly has depth. All four are marked,
which is what leaves it no internal join to shear: the only step anywhere is
where the roll meets the wall, and that is what the coping is hiding.

The other half of the rule is unchanged and load-bearing: a drape emits no
collider and nothing was ever measured against it, so `sway.ts`'s prohibition on
marking anything a collider stands in for is satisfied by construction rather
than by care.

Two consequences are worth stating plainly, because both look like bugs:

- **A swaying group needed its own ink and no longer does, which is the
  cleanest thing the screen-space pass bought.** Babylon's hull could not follow
  the wind and the reason was mechanical rather than a preference:
  `OutlineRenderer.isReady` builds the hull's effect with a hardcoded attribute
  list of position and normal — `const color = false`, literally — and a
  hardcoded `uniformsNames` with no clock in it, and patching the shader source
  reaches neither list. So the hull saw neither the wind nor the per-vertex
  weight: a leaf leaned out from under a shell left standing at the rest pose,
  and a third of a metre against a five centimetre line is a dark ghost of the
  still canopy hanging behind the moving one. What covered that was
  `MapBuilder.inkTwin` — one INVERTED HULL MESH per swaying group, cloned so it
  shared its source's `Geometry`, wearing a `CEL_INK` material that had the
  wind, the weight, the eye and the fog. It worked, and it cost a mesh: 53 of
  them on Coldharbour and **144 on Harrowmead**, each a draw with a material
  switch, plus a build phase, plus a `noReflect` flag (an inside-out hull is a
  sealed room to a probe parked inside it) and a `block` key it had to carry so
  `WorldCulling` could not strand one. Both of those flags are gone with it —
  `noReflect` has no writer and its filter came out of
  `ReflectionSystem.opaqueWorld`, which is a rule and not a tidy-up: anything
  inside-out added back owes it again.

  `CelInk` reads the depth buffer, and the depth buffer already has the leaf
  where the wind put it. Sway is not a case it handles — it is not a case at
  all. `mergeByMaterial` no longer takes the ink off a swaying group at
  all — there is nothing to take off.
- **The shadow it casts is the REST pose's, always.** The depth map is rendered
  from Babylon's own shadow shader, which never sees the displacement, so the
  dapple does not move — and, more importantly, does not *stutter*: the map
  re-renders whenever the snapped focus moves, and a shadow that followed the
  wind would jump to a new phase every time the player walked a texel. Static is
  the better of the two answers here, and at Greyfen's 28-degree sun a frond
  throws its shadow nineteen metres, where nobody is correlating one leaf with
  one patch of light.

**The ramp cannot draw a PALM CROWN, and it failed in the most visible way it
could.** Every frond on a jungle palm leaves the crown head between nine and
ten metres up, and a ramp in height hands every one of them very nearly the
same travel — so the whole crown slid back and forth as one piece over a head
and a bole that stood still. That is the ramp's whole premise (one number per
vertex, from where it ended up) meeting a shape whose motion is decided by
where each leaf is ATTACHED, which the merge throws away.

**So a layer may be RIGGED instead (`frond`, `rig: true`), and the anchor the
merge throws away is written BEFORE it.** The builder still knows each frond's
root, so `featherBlade` writes every vertex's place on its own frond into the
`uv` buffer (`swayRig`): how much of the tip's travel it takes (`frondBend`, a
uniformly loaded cantilever's deflection — zero with zero slope at the root),
the frond's phase, and how far out from the rib to a pinna's point it is. That
is `writePaletteIndex`'s trick: a merge concatenates vertex data, so a
per-vertex value survives it where a per-mesh one does not. Three rules hold it
together:

- **Everything a rig says is a SCALAR.** The merge bakes a placement into
  positions and normals and leaves `uv` exactly as it found it, so a position
  or a direction written there would be in the prop's frame on a mesh that is
  in the world's. A frond's heading is the one thing the motion would like and
  cannot have; the flap is vertical and the swing crosswind instead.
- **`uv` is the buffer because it was already there.** Every part in the world
  carries UVs (the merge's all-or-nothing rule), so a rig costs no memory and no
  new buffer. On anything not rigged they are its place on its painted marks ("The
  paintwork", which is why a leaf has none); the vertex stage reads them as a RIG
  only behind a NEGATIVE red channel, which only a rigged layer's bake writes (the negative of its `rig` index, -1 a frond and
  -2 an ash bough). A ramp is never negative, so the vertex stage's branch
  stays coherent per draw and 0 still means planted.
- **A rigged layer takes no ramp at all.** The head and the bole do not move,
  so any ramp on a frond is a slide at its root. Every frond's root has a bend
  of 0, and the crown cannot come off the head whatever the numbers say.

**What it draws is three motions over the one gust** (`CONFIG.wind.frond`).
The gust is the ramp's own travelling field, so a gust still rolls across a
stand, but it is spent as a PRESSURE: the crown is pushed downwind and never
pulled back past rest, where the ramp's symmetric swing leaned every crown
INTO the wind half the time. Under it each frond flaps and swings on a phase
AND a rate of its own (±15%), so a crown's fronds drift in and out of step
rather than nodding together, harder inside a gust than out of one. Over it the
pinnae flutter on a short wave running along the frond — nothing at the rib,
most at a point. No normal is moved for any of it: the cel shader's facets come
off the displaced position, so a turning pinna catches the light by itself.
The phase is hashed from numbers the builder had already drawn (`rigPhase`), so
the rig took no draw from any stream and moved no tree, pinna or vine.

**The liana veil rides its frond rather than having a motion of its own.** A
strand hangs from a blade `buildJungleTree` measured it against, and it carries
that frond's phase and its bend AT THE HANG on every vertex (`LianaHang.bend`,
`phase`) — so the top of the strand and the rib above it compute the same
displacement and there is no join to shear. Left on the canopy ramp it hung
from nothing: a third of a metre of travel under a blade that moves a few
centimetres there. The collar and the strand hung on the bole carry a bend of
0, because the bole does not move.

**What it measured**, Greyfen at 1920x1080 on the Windows box, two runs each
way round a jungle stand: 460.5/460.8 fps against 464.1/464.8 under the
canopy, 471.2/468.2 against 458.8/471.4 across the stand — inside the run to
run spread — and 484.2/486.4 against 434.6/434.8 from a high oblique, faster
both times for a reason not chased down.

**The hedgerow ash is the second rigged layer, `bough`, and it rigs a whole
crown rather than a ring of fronds.** Its clumps are five to nine metres up,
so the ramp slid the crown as one piece for exactly the palm's reason; the
builder writes every vertex above the FORK — leaf and wood alike — `frondBend`
of its distance from the fork over the crown's span, and the beat of the bough
it grows on. Bend is a function of POSITION and
nothing else, so a bough and the leaf it buries itself in compute one
displacement where they meet; the beats differ only between boughs, and every
bough meets the next at the fork, where the bend is 0. That is what lets the
WOOD move — the boughs bend from the fork, which a ramp could never draw.
**Kurenai's Japanese maple is the same crown** (`props/crown.ts`: flatter clumps
and another leaf) on the same layer and the same numbers: a second tree on
`bough` is a builder writing the rig, never a third layer. **The bamboo is a third
(`props/bamboo.ts`), and it bends from the GROUND**: a tree's bole carries a collider
and may not move, a stand of bamboo is non-blocking and has none, so each vertex is
written `frondBend` of its distance from its own culm's FOOT and the whole culm sways
with its leaf, each on a beat of its own. **So nothing may ever give a stand a
collider**, which would stop rounds where the culm is not.

**The ash's leaf RUSTLES rather than flutters, and the difference is the one
thing a bough packs that a frond does not** (`boughRig`). The frond's flutter
is a ripple whose phase runs through WORLD space, and on the ash's first cut it
was spent on every leaf point: across one cluster each point was on its own
phase, so the cluster warped, and over a whole crown that read as HEAT HAZE.
A bough vertex carries the phase of its own leaf CLUSTER (a patch: an ash's
spray, a maple's hand) and a SIGNED tilt — where it sits across the cluster along a level
axis through the stalk — and the shader tips it by that tilt times ONE number per cluster: linear across the
cluster, which is a rigid turn at the angles a leaf turns through. The number
is three incommensurate partials at the cluster's own rate (±25%), under a slow
swell of its own and the passing gust, so the crown is busy in patches and
harder as a gust arrives; a patch keeps the tone it was given as it turns. To fit it, the bend is
stored to 1/1023 in u's whole part with the leaf's phase in its fraction.
**The rustle fades out between 30 and 70 m from the eye** (`rustleFade`, the
vertex stage's one read of `camPos`), which the frond's flutter does not:
past it a leaf cluster is a pixel or two, and a band flipping on each is a
twinkle with no shape. The red channel's magnitude picks the layer, so the two
share one branch, one sway and one decode with two sets of numbers.

**The other layers stay on the ramp, and a builder that moves one across owes
the rig on every vertex of every mesh it marks**, the merge key keeping a rigged
group apart from a ramped one. The pine's whorls are
candidates; the hung cloth is the case `FINDINGS.md` 33 was waiting for.

The clock is `CelMaterialFactory.updateWind`, advanced from
`updateCameraAndLighting` beside the grass field's rather than from `Game.tick`
beside the shader's eye. The eye is owed by the states that simulate nothing; a
clock is owed by none of them, and a canopy still leaning over a frozen field
under the pause card would be the one thing in the valley the pause did not
reach.

**Four light terms, not three.** Beside the key light, the flat ambient and the
point lights there is a *hemispheric* term, `skyLightColor`, applied by `n.y` and
never gated by the shadow map: full strength on up-facing surfaces, nothing
underneath. It is what makes streets, roofs and open ground read as moonlit while
walls and undersides stay black — flat ambient alone lifts every face equally, which
reads as a grey wash. Because it is ungated, a roof in the moon's shadow still
catches it. It lifts *albedo*, so a bright material (the cobble street) gains far
more from it than a dark one.

**The key may WRAP, and that is how a low sun is lit in a cel frame**
(`EnvironmentSpec.lighting.keyWrap`, 0 by default, so a map that says nothing is
Lambert exactly). Under Lambert a 14-degree sun hands a flat floor a quarter of
the key, the sky fill becomes the brightest thing on the ground, and a golden hour
photographs as dusk — and raising `intensity` to fix the floor clips every
sun-square wall against the soft shoulder, which comes back khaki. The wrap lifts
a facet's cosine by `wrap * (1 - cosine)`: a wall square to the light is untouched
and the floor climbs bands, so whatever faces the light is LIT and the terminator
is where the two-tone break falls. Three things about it are load-bearing:

- **The lift is keyed on the GEOMETRIC facet and ADDED to the bumped cosine**, so
  the ground's relief keeps its whole amplitude rather than being squeezed by
  `(1 - wrap)` — a raking sun over cobbles is exactly where the relief is the
  picture.
- **It fades in over the first few degrees of the terminator** (`smoothstep(0,
  0.08)` on the geometric cosine), so a facet grazing the light, where the shadow
  map is least sure of itself, is not handed a full band of key to show its acne
  in.
- **A map's wrap is DERIVED, never picked.** A lifted cosine moves where the band
  edges fall, and `band()`'s edges are at `n + 0.5` of `ndl * 4`: a wrap that puts
  a flat floor on an edge makes every gentle slope flicker between two bands. The
  value to state is the one that lifts `sin(elevation)` to exactly 0.75, the
  centre of a band — `(0.75 - s) / (1 - s)` — which is 0.667 on Harrowmead, 0.578
  on Coldharbour and 0.529 on Greyfen, and each keeps a facet tilted seven degrees
  either way inside the band. The first values tried (0.55, 0.4, 0.3) each put
  that map's flat floor within a smoothstep of an edge, and the first of them
  looked right on a level street, which is exactly why it has to be computed.

It reaches the cel materials and the grass, the two surfaces that take the key as
a cosine. Not the water, which takes the sun as a reflection.

**Two more terms are per-material opt-ins, and they are three cache variants rather
than a matrix.** `getGlossy` adds the toon specular (`specColor`/`specShininess`)
and `getTranslucent` the translucency band (`transColor`) — the key light coming
*through* a thin surface, for stall awnings and for every crown in the game —
a pine's needle tiers, a jungle palm's pinnae, a hedgerow ash's leaf (which takes it
through `getLeaf`, below). Both default to a
**black colour**, which is what makes them free on materials that skip them: every
cel material carries both uniforms and zero multiplies the term out. A material is
matte, glossy *or* translucent — never two — because the cache is per colour and an
axis that multiplies is an axis that costs. Another such variant means a spec type,
an `apply*`, a `get*` under its own key and one entry in `UNIFORMS`. (It used to
cost a fifth thing — teaching `outlineInkFor`'s regex the new
`cel-<variant>-#rrggbb` name, or the ink fell back to a neutral colour. The ink
is a screen-space pass now and has never heard of a material name.) The
translucency term is directional both ways — it
needs the eye looking into the key light *and* the facet turned away from it — so it
can only be judged from under the thing, moonward.

**A crown drawn as PATCHES of leaf is lit by its clump, not by its facets**
(`getLeaf`, `CEL_LEAF`; the hedgerow ash's, the Japanese maple's and the bamboo's, whose
mass is a plume about its culm). A facet a leaf is a light sliver and a
dark one, four hundred times over, and what the eye gets is crumpled paper; what a
painter draws is a mass with a light top and a dark belly whose EDGES are leaves. So
every vertex of a patch carries the one normal its clump has there, the shading reads
it as it is (`facetNormal`), and the bands fall on whole patches. Three things come
with it. It is one open SHEET drawn from both sides (`CelRecipe.twoSided`, the
pipeline's `cullMode`), which is half the triangles of a closed leaf and why it may
never cast. The key is taken off a patch on the FAR side of its clump (`farSide`),
or a gap in the near side shows a lit leaf where the inside should be. And its
translucency asks how square the sheet is to the light and not which way it faces.
Shading by facets that turn to the eye was tried and is worse than either: a patch
hanging off a shoulder is seen from under by anybody on the ground, so half the lit
side went dark.

**The specular's top two rungs are MIRRORS, and that is a third thing rather than a
brighter highlight.** `SpecSpec.mirror` is what turns it on, `CONFIG.graphics.
spec.rifleChrome` and `riflePlate` are the only entries that state one, and the
weapon finishes are the only surfaces that wear them — the world never enters the
block. What it adds
is the ROOM down the mirrored eye ray: a hard horizon between what the light is
worth looking up and what it is worth looking down, the key light as a wide
banded lobe on that ray, and every point light in range the same way, all tinted
by the surface's own albedo and weighted by Schlick. **It is the one surface in
the game that answers a point light with anything but diffuse**, which is what
lets a chrome weapon see the lantern it walks past.

Three things about it are worth knowing before touching it, and each is written
out at length in the shader because each was photographed the other way round
first: it is the *light* in a direction rather than the *picture* in it, because
the picture on a night map is 0.03 and a mirror built from it is a grey object;
it is **added** and never mixed toward, because a mix makes chrome darker than
the paint it is supposed to outshine; and the horizon is **hard**, because a
weapon is a box whose plates all reflect within a few degrees of the horizontal
and any smooth gradient hands every one of them the same value.

**`SpecSpec.metal` is what tells a PLATE from a polish**, and "added, never mixed"
is the polish's rule alone. A lacquer's colour is lit and the room laid over it; a
metal has no colour but in what it hands back. Drawn as a polish, a pale one is
nearly white from its own shading before the reflection is added, and what clips
next is one channel at a time, so gold ran to lemon and bronze to orange. So a
plate's own shading goes by `metal`, the sum is held under the ceiling by its PEAK
so its hue survives however bright it gets, and its highlight is the metal's
colour too. At `metal` 0 all three are the identity, bit for bit.

Unlike the glazing below it is a **uniform branch** and not a define — the same
call the albedo weathering's mask makes. `specMirror` is constant across a draw,
so the block (its light loop included) is coherent and skipped whole on every
matte, satin and metal material; what forces the glazing into a define instead
is its cube SAMPLER, which a bind group cannot make conditional.

## Fire: a drawing on a sheet

Every open fire — the fire drums, the watchtower's signal brazier, a hearth, a
candle, a molotov — wears ONE material, `FlameMaterial`
(`shaders/FlameShader.ts`), on ONE program (`shaders/wgsl/flame.ts`), and a
building says `b.flame(...)` beside its `b.light` and `b.sound`. The geometry
is `world/flame.ts`'s, or `systems/FirePatch.ts`'s for a molotov
(`docs/grenades.md`).

- **A flame is a SHEET turned to the eye with its flame drawn on it per
  pixel.** Solid tongues came first and could not be saved: a tongue is rooted
  for good, so whatever ate its tip it stood there like a petal, and its core
  was a lampshade cut flat along the ground. A drawing has no such limit.
  `flameHeat` is four tapering TONGUES off one narrow root, each surging on its
  own, and two TIPS at a time torn off and burning out alone, joined by a smooth
  union, which is what necks as two shapes part. One climbing draught bends them
  all, so a flame leans as a whole.
- **A flame is SLENDER** (`world/flame.ts`): the drawing stretches with its
  sheet, so a sheet as wide as it is tall is a squashed flame. A wide fire is
  more flames, never wider ones.
- **The heat is cut HARD into the fire's five inks**, no gradient anywhere,
  with a pen line in the darkest where it goes out. The pen is one screen
  pixel's worth of heat (`fwidth`) and is capped, or a far fire is all line.
- **A fire is several sheets off each other's plane**, so it has depth as one
  walks past, and a sheet leans back under an eye above it, or a fire seen from
  a roof would be edge-on and gone. A fire under `WICK` is one sheet.
- **Its foot is ragged and rounded** (`teeth`): a flame never ends in a line.
- **Every corner of a sheet stands on its ROOT**, and its layer, corner, seed,
  height and half-width are packed in `uv`. That is what lets a fire go through
  any merge and any turn a prop is given: it has no shape until the shader
  stands it up. A prop's SCALE therefore moves a fire's root and not its size.
  Neither face is culled, because a mirrored merge turns a winding over.
- **The seed is half where it stands**, so no two fires in a street burn alike
  and no rng is spent building one.
- **The shape boils on TWOS** (`CONFIG.graphics.flame.fps`, 12) — it changes
  drawing a dozen times a second, which is what reads as a drawn fire — and the
  embers move on the smooth clock, because a point stepping up the screen is a
  stutter and not a style. The clock is the WORLD's
  (`CelMaterialFactory.updateWind`), so a pause holds the fire with the canopy.
- **It casts nothing and is in no bake.** A moving caster turns the world's
  shadow map into a per-frame redraw, so a fire that casts is REFUSED
  (`BlockHandover.takeFire`), and `vertexShading` skips it.
- **It is opaque**: fogged as the cel shader fogs, and writing `opaqueAlpha`
  into the coverage channel.
- **Its bloom is per band**, through the mask twin, so the heart blooms and a
  red lick barely does — at full bloom the bands wash to one yellow.

## The glazing: the one thing here that is not opaque

`getGlass` is the fourth variant and the odd one out three times over, and each
difference is forced by what a window is. (A fifth, `getInk`, made the wind's ink
twins; it went when the ink became a full-screen pass in 36855c2.)

**It is a DEFINE (`CEL_GLASS`) rather than a uniform**, unlike the two above. The
trick that makes those free is that a black colour multiplies the term out — but
this one is a `reflect()`, a `pow()` and a sky gradient, and there is no value of
any uniform that makes a GPU skip them. Every wall, roof, road and rig in the
frame would evaluate a reflection to keep the roster uniform.

**It writes a per-pixel ALPHA, and it is the only material in the world layer
that does.** A pane is two layers over one another: what it reflects, and the
tint of what you see through it. `CONFIG.graphics.glass` carries the four numbers
— `reflectance` face-on, the Fresnel `falloff`, the sun `halo`'s width and how
dark the `tint` is — and the shader composites the pair into one colour and one
alpha, dividing by that alpha because the rasterizer is about to multiply by it.
The material's own `alpha` stays 1; what puts these panes in the blended run
is the key's `blended` (`BlockHandover`'s pass masks; `needAlphaBlending` in the
`ShaderMaterial` options until `BABYLON_EXIT.md` X6.1c). The see-through
pipeline writes no depth (`GlassDraw`, as Babylon's `setAlphaMode` cleared the
depth mask for any blended draw) — so panes are sorted rather than z-buffered, which is why the glazing
merges per map block (`MapBuilder.paneGroup`) and why a transparent mesh costs
more than its triangle count says.

### The second half of it does not write an alpha, and that is where the frame went

**`CEL_GLASS_BACKED` is the same shader over a KNOWN backdrop.** Most glazing on
a city map is not seen through at all: a tower's curtain wall hangs 0.04 m off a
solid shaft, a punched window is drawn on the same shaft, a clerestory sits on
brick. For those the layer behind the pane is not the framebuffer — it is that
mass, on a parallel face a hand away, under the light term the pane has already
computed. `Build.pane({ backed })` names its palette colour, and the composite
folds:

```
  C*alpha + B*(1-alpha),  C = (sky*fres + col*tint*(1-fres))/alpha
                          alpha = fres + tint*(1-fres)
    ==  mix(mix(B, col, tint), sky, fres)          since 1-alpha = (1-fres)(1-tint)
```

**That is exact, not an approximation** — the only thing assumed is `B`, and the
builder is the one thing that knows it. What it buys is not the divide it saves
but the ALPHA it no longer needs: the sheet writes depth like any other opaque
surface, so the mass behind it is rejected before it is shaded. Measured on
Coldharbour, where glazing covers **16–45% of the screen** depending on where
you stand: that third of the frame was being shaded twice, once for the shaft
and once for the pane, with the more expensive of the two shaders on top. 98% of
the map's glazing triangles are `backed`.

The picture is not identical to the blended one it replaced, and the difference
is small: against a run-to-run noise floor of 0.02/255, a street view differs by
a mean of 0.63/255 (4.97% of pixels) and a curtain wall filling the frame at 2 m
by 1.72/255 (15.87%, worst 72). The residual is believed to be the soft
shoulder — `col` goes through it and `glassBackdrop * light` does not — plus
geometry that was faintly visible through the glass and is now occluded.
Neither has been confirmed.

**It pays only if the pane is drawn FIRST**, and Babylon would not do that on
its own: its default opaque sort is `PainterSortCompare`, which groups by
material id and leaves depth to chance. `Game`'s constructor installed a
front-to-back comparator with `scene.setRenderingOrder(0, …)` — its own rather
than `RenderingGroup.frontToBackSortCompare`, which reads a `_distanceToCamera`
that Babylon fills in only on the transparent path — while Babylon's queue drew
anything (nothing since X5.3c; the comparator went with the scene at X6.1h).
Our renderer's backed panes are drawn nearest first by its own pull
(`Game.glassPull`), ahead of everything else of ours. The sort is a visual
no-op by construction (opaque draws are order-independent through the depth
buffer) and worth having on its own: a street of towers occludes most of
itself.

**Memoising it — one bounding-sphere read per submesh per frame, stamped on the
frame id and the eye — changes nothing.** A/B'd in one session, three paired
windows a map:

| map | fps, shipped -> memoised | allocation |
| --- | --- | --- |
| cinderhaven | 110.5 -> 108.6 (-1.7%) | 68.9 -> 69.1 MB/s |
| sarab | 117.1 -> 114.8 (-2.0%) | 71.6 -> 70.1 MB/s |
| coldharbour | 167.1 -> 164.6 (-1.5%) | 79.8 -> 80.8 MB/s |

Every figure is inside the noise floor and the allocation does not move at all.
`SubMesh.getBoundingInfo()` is a field read and allocates nothing; the
attribution was V8 smearing across a function called 22,000 times a frame — see
`docs/profiling.md`'s sampler note under "Finding WHO allocates", which this is
the worked example for. **The comment in `Game`'s constructor was right**: two
bounding-sphere reads per comparison is microseconds against the fill it buys
back.

**What stays blended is what something is meant to be legible behind**: the
breakable shopfronts, where `tint: 0.4` exists precisely so a lit interior reads
from the pavement, and a car's greenhouse, which `buildCar` models a dash and
seat backs into for the same reason. **`backed` is a claim about the WORLD and
nothing throws when it is false** — the geometry is legal either way and the
result is a flat sheet where a room should be. The test is what a ROUND does: if
one stops on something solid within centimetres, the eye stops there too.

The two are separate MATERIALS, and that is what makes the split cost nothing
anywhere else: both of `MapBuilder`'s merges already group by material, so a
building that glazes in both kinds falls into two merged meshes without either
merge being told glazing now comes in two. The one thing that had to learn is
the probe count — see below.

**Both kinds carry a depth BIAS, and it is the only one in the renderer.** A
pane hangs a few centimetres off the wall behind it — a tower's curtain wall
(`kit/city/tower.ts`) stands 0.04 m of glass over the shaft, with the collars
proud of that again — and the depth buffer loses that gap with distance. The
near plane is 5 cm because the viewmodel's optics sit inside 5 cm of the eye,
and against a buffer resolving 2^-24 of the range that leaves a step of 1 cm at
90 m, 3 cm at 160 m and 27 cm at Coldharbour's fog wall. Measured square-on with
the pane held at a constant size on screen, with no bias at all: full
contribution at 40 and 90 m, **nothing at all from 180 m out** — every distant
tower back to blank concrete, with a correct shader and correct geometry.
`CelMaterialFactory.GLASS_DEPTH_UNITS` (-16) is a polygon offset in the buffer's
own units, so the correction is millimetres up close and metres at the far end,
exactly where the error is; the near plane is spoken for and `maxZ` is worth
nothing here (measured). What it costs is the fins and collars standing
0.1–0.2 m proud of the glass, which the bias overdraws past ~100 m where they
are a pixel or two of trim.

**The buffer is `depth32float` and the unit is DEFINED differently for a float
format, so sixteen is a re-measurement rather than a number carried across.**
`stencil: false` picks the format (see the no-stencil note below), and WebGPU's
constant term for a float one is `depthBias * 2^(exponent(the primitive's own
depth) - 23)` rather than `depthBias * r` for a constant `r`. That lands on the
same `2^-24` everywhere a shipped map is drawn — a depth in [0.5, 1) is every
fragment past a few metres — which is why the answer did not move much, and it
is not something to assume the next time the flag does. Re-run on the north
tower's 542-sheet curtain wall with the rest of the map hidden and the glass
tinted so a surviving sheet is countable (`plans/webgpu-ref/depth.mjs glass`,
which throws "owes a port" since `BABYLON_EXIT.md` X4.6e: it reads Babylon's glazing
meshes, which a round no longer has, `FINDINGS.md` 69), the pane's own share of the frame is:

| units | 40 m | 90 m | 130 m | 180 m | 220 m | 260 m | |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 84.0 | 68.1 | 67.1 | **0.7** | **0.6** | **0.6** | goes between 130 and 180 m |
| -4 | 84.0 | 68.1 | 67.1 | 65.2 | 57.3 | **8.4** | thins, then goes |
| -8 | 84.0 | 68.2 | 67.2 | 65.3 | 64.9 | 64.0 | |
| -12 | 84.0 | 68.2 | 67.2 | 72.2 | 72.5 | 72.0 | the far end complete |
| **-16** | 84.0 | 68.3 | 67.8 | 72.5 | 72.8 | 72.3 | **shipped** |
| -24 | 84.0 | 68.6 | **75.0** | 72.6 | 73.2 | 72.4 | the transoms eaten |
| -64 | 84.0 | **77.6** | 75.7 | 72.8 | 73.0 | 72.4 | |

**It is bracketed on both sides now, which it never was.** -12 is the floor:
under it the far end thins and then goes, and -4 collapses outright by 260 m.
-24 is the CEILING, and what it costs is legible rather than statistical — at
130 m the horizontal transoms across the curtain wall stop being drawn, which is
the +7 points of "extra" glass in that row and reads as a wall that has lost its
banding. Sixteen sits between the two with room on each side. The blended kind
is the same shape and far less of it: the map's biggest unbacked group is eight
sheets of shopfront, the bias roughly triples what survives past 90 m, and at 2%
of the glazing all of it at street range, the backed reading is the one that
decides the number.

On a `backed` sheet the same bias earns a second job it was not written for:
now that the pane writes depth, it has to WIN against the mass it hangs on
rather than merely be seen over it, and biased toward the eye it does — at
every distance, for the same reason it was needed at all.

### The glazing and the reflection bake

**The reflection is built in two goes: an analytic sky, and the city over the
top of it out of a cube.** The sky half is the older one and is unchanged — it
mixes `fogColor` at the horizon toward `skyZenithColor` overhead, down the
mirrored eye ray, plus the key light as a broad halo where that ray points at
the sun. `skyZenithColor` is the one uniform taken from the map's DOME rather
than from its lighting block (`SkySpec.zenithColor`, falling back to the flat
`skyColor`) — a reflection is a picture of the sky, not the light the sky
throws, which is what `skyLightColor` beside it already is. The horizon end is
`fogColor` because `SkySpec.horizonColor` is required to sit close to it, which
is the one place that requirement is load-bearing rather than cosmetic.

**The city half is DECIDED by `systems/ReflectionSystem.ts` and DRAWN by our
renderer** (`render/ProbeBake.ts`, X3.6c) — the only bake there is since
X3.7c, which deleted Babylon's `ReflectionProbe` path. It is affordable for
one reason and it is the same reason the whole world layer is merged and
frozen: the world is static, so this is not a pass, it is a build step that
happens to run on the GPU.

**`ReflectionSystem` decides everything about the bake** — which probes,
where each stands, what it leaves out, how far it reaches, when it is
released, and whether an install bakes at all. `ProbeBake` decides nothing.
Every surface of ours is in it — a block, the landform, the emissive palette
with its slots — and of Babylon's meshes none: the glazing is in no bake, and
a FIRE is left out as Babylon's bake left it (`FINDINGS.md` 51). **Since X3.7b
no mesh is made of what ours draws, so any other surface is one the
bake would owe and cannot draw** — REFUSED at the TAKE, on every map whether
it has glazing or not (`BlockHandover.onSurface`; until X6.1g it was made a
Babylon mesh and refused at the install, `strayMesh`): the world fails (`Game.worldFailed`, the menu and a toast), and a DEV build throws
after it so `merge:hash` refuses the map. **A build our bake holds no world
for bakes nothing** — a round whose world has already failed, and the map
editor's build while it stood — and a bake that cannot draw the world it was handed fails the world
too (below). A bake that drained depends on our renderer for nothing: its
cubes stand.

- **`ProbeBake` owns the cubes** (`rgba8unorm`, six layers, the full mip
  chain, `COPY_SRC` so a readback needs no help), never destroyed but with
  the bake; each is handed out as a `ProbeCube`, and `ReflectionSystem`'s
  pools (`pools`, by pool and slot) are the one index of them. **Every reader
  reads a cube where it lies**: the water since X4.6d (`WaterDraw`), a round's
  glazing since X4.6e (`GlassDraw.point`), each through a view of its own over
  all six layers and every level, sampled as Babylon's WRAPPED view of a cube
  sampled it (trilinear, and the wrap `INVCUBIC_MODE` gave). That wrapped view
  (`wrapCubeTexture`) went at `BABYLON_EXIT.md` X5.3d with its last reader,
  the map editor's build's glazing, which sampled the default cube through it.
  **The DEFAULT cube is a cube of ours that nothing
  bakes** (`ReflectionSystem`'s constructor, before any map): WebGPU makes a
  texture zeroed, so it is alpha 0 on every face and level — the sky — and it
  is only ever bound at a strength of 0, where `mix(sky, city, 0)` is the sky
  whatever the cube holds. It replaced Babylon's probe 0 at X3.7c, which had
  been cleared by six empty face renders to the same zeroes.
- **A face is the face Babylon's probe baked**: `ReflectionProbe`'s six
  looks in its layer order with its up, a 90-degree square perspective over
  the camera's near and far planes in the half-z range (`src/math`'s copies
  of Babylon's two helpers), drawn upside down as every render target is,
  cleared to transparent black — the cube layout every reader samples.
- **It is culled as a VIEW of the main pass's tables** (`WorldBlocks.probeView`,
  a slot a face), OPENED when a bake is queued and DESTROYED when it drains,
  so a round holds none. Its pass bit is `PASS_PROBE`: every taken surface and
  scatter part, and the emissive palette's surfaces. Its two tests: the reach
  to the near side of the SURFACE's sphere (`PROBE_SPHERE_REACH`, where every
  other view measures the block's box) and the probe's own blocks left out
  (`PROBE_EXCLUDE`) — a cell of more than 32 blocks left out WHOLE, one rule
  on the CPU (`exclusionOf` sets every bit) and the GPU (a block past the
  32nd has no bit). A scatter INSTANCE is reached by its own sphere. Each
  face is culled against its own frustum, so a face draws only what it can
  see.
- **The palette is drawn by a program of ours** (`render/emissiveWorld.ts`,
  the one body `shaders/wgsl/emissiveWorld.ts`), its table and fog band a
  PULL off the factory (`CelMaterialFactory.emissiveRecipe`), its depth bias
  per material. **No fire is drawn**: there is no flame program on our side
  until the fire moves (X4.4).
- **The eye is PASSED, never borrowed**: the bake's frame is a
  `FrameUniformBuffer` of its own, filled ONCE a recorded frame by
  `CelMaterialFactory.fillBakeFrame` (`fillFrame(out, true)`: the frame's
  values with `opaqueAlpha` 1 and the clouds' shadow held off) — each face's
  camera, its view-projection and its probe's eye, reaching it through a
  staging slot copied in the encoder ahead of its pass. Nothing on any
  material moves, which retired the bug class Babylon's bake had (below).
- **The mips are ours** (`render/cubeMips.ts`): Babylon's
  `generateCubeMipmaps` number for number, each level a box average of the
  one above, recorded after a probe's sixth face.
- **The budget is PROBES** (`probesPerFrame`, 8 — `ProbeBake.perFrame`,
  which `ReflectionSystem` asks, off its own queue, `jobs`), released from
  `onBeforeRenderTargetsRenderObservable` once the bake's pipelines are built
  (`ProbeBake.ready`) and recorded as the next main pass our renderer
  prepares begins, into the encoder the host submits first and AFTER the
  world's shadow maps and the lamps' atlas (`Renderer.onFrame`'s `late`), so
  a face samples them as that frame draws them. `bakePending` counts the
  queue and the released-not-recorded. Coldharbour's 39 drain in 5 frames of
  5-6 ms, ~41 ms of wall clock, on the Windows box. The view of the culls
  holds 9-28 MiB while it stands (Hollowmere 9.0, Sarab 9.6, Greyfen 12.1,
  Harrowmead 12.1, Coldharbour 15.3, Kurenai 16.6, Cinderhaven 27.6: almost
  all of it the second index buffer, as large as the map's).
- **A world the bake cannot draw is the world's failure** (X3.7b, X3.7c): the
  handover hands the bake its world WITH the install's failure
  (`ProbeBake.setWorld(source, failed)`), and the bake tells it whatever it
  finds it cannot draw — a view of the culls it could not make or that did
  not build (`open`), or a mips pipeline that failed. That pipeline is asked
  ONCE, for the session, and every world handed over waits on it, so a
  failure fails every round after it at its install — the fact being the
  pipeline's settled promise rather than a latch on the bake. Nothing is
  dropped or handed back: the world fails and `Game` tears it down after the
  task in hand.

**The glazing is no longer the only thing that samples a probe.** The water
takes one per body from a pool of its own, without the parallax correction and
at an explicit LOD — see the water section below for why both of those invert
here, and the `celProbe` include for the uniforms and the Y flip the two
share.

**There is one probe per GLAZED BLOCK, and that count is the whole design.**
One cube for the map cannot show the building opposite — which is the only
thing a reflection in a city is really made of. A pane returns what lies in the
mirrored direction, and a bake taken 150 m away has the right city in it seen
from the wrong place: the tower across the street lands in the pane at the
angle it subtends from the middle of the map. A cube per PANE is the other end
and is not on offer, because Coldharbour draws 6,139 sheets. What makes a
middle affordable is that the glazing is **already merged per map block**
(`MapBuilder.paneGroup`) — 37 blocks of it — so one probe per block costs 40
cubes and **not one extra draw call**. Each block's mesh gets a material of its
own, which is the one place `CelMaterialFactory`'s per-colour cache is
deliberately widened: a cube is not shared state, it is one probe's picture of
one place. The probe stands within ~25 m of every pane it serves rather than
~150.

**Per BLOCK, not per merged mesh, and the distinction started mattering when
`backed` glazing arrived.** A block glazed in more than one material is more
than one mesh — a brick tower is its lobby front blended and its punched windows
opaque — and all of them want the same picture of the same street. So
`ReflectionSystem` keys its slots on `PaneGroup.block`, the merge's own key,
and the second group on a block reuses the first's probe. Coldharbour was 71
glazing groups over **40 probes** (measured before the shophouses' sashes
stopped being panes), which is exactly what it was before the
split: the bake stays a function of how many blocks are glazed rather than of
how many kinds of glazing a builder happened to reach for. The key is asked for
rather than inferred because "the same building" is a thing `PaneBlocks`
already decided — a distance test between two centres has to guess, and the two
centres are not comparable anyway (a tower's is the middle of its shaft, a
shopfront's is out on the pavement).

Faces are 128 rather than 256, because the resolution is now a per-probe cost
(~520 KB each, ~19 MB for Coldharbour) and it buys detail a Fresnel-weighted,
tinted, hazed reflection cannot show — while WHERE a bake is taken from decides
whether the building opposite is in it at all. `FINDINGS.md` §10 is the entry,
and the distance cull it refused at 140 m is now taken at 800 — see the
ceilings below for why the answer moved and what the radius costs.

**What Babylon's bake taught, until X3.7c deleted it** — the reasons the bake
is shaped as it is. It was priced `probes x 6 faces x render list`, a draw a
mesh a face, and all landed on the frame after the install: Coldharbour's 40
probes over 175 meshes were 41,934 draws and ~2.3 s in that frame (1.4-2.1 s
on the Windows box, 2.3 s under SwiftShader), and at 1500 m the same rule
asked for 11.2 million draws in one frame and the 900 m proving ground for
1,373,340 — and **the D3D12 device was LOST inside that one command
submission** (`ID3D12Device::CreateDescriptorHeap`), which is a resource
ceiling and not a timeout, so a slower bake fails identically and only a
smaller one does not: the reason ours is SPENT over frames (`probesPerFrame`)
under the loading card. A cube target has no frustum culling of its own, so a
probe drew its whole list six times; a per-face cull on Babylon's
`getCustomRenderList` took a 900 m install from 1,469,484 mesh-draws to
284,097 without moving a pixel, which is why ours culls each face by its own
planes. Minting a probe cost the SCENE: each of a cube target's six render
pass ids walked every mesh of the scene through
`releaseRenderPassId(undefined)`, 1,298 ms at 900 m and 6,551 at 1500
(`ENGINE_UPGRADE.md` S5c), cured by hiding `scene.meshes` around the
construction. On Babylon 9.28 every baked face's draw wrapper held a uniform
slot and a bind group of its own (PR #18880), and the proving ground's
~284,000 bake draws lost the device to E_OUTOFMEMORY until each probe gave its
passes' wrappers back. And the bake BORROWED the shader's eye: every cel
material was moved to the probe and put back once around the render-target
block, after a first version that hooked each face put the install frame's
fog at a point inside the map. Ours mints no wrapper, walks no scene and moves
no material.

Three numbers in `CONFIG.graphics.reflection` bound the rest, and **none of
them binds on any map that ships**:

- **`probesPerFrame` (8) spends the bake over frames** (above), and **those
  frames are the LOADING card's, which is a state-machine fact rather than a
  rendering one.** `installMap` is one synchronous turn, so no frame can render
  inside it and the whole queue is outstanding when it returns; before the
  card waited, the frames spending it were the first frames of `deploy` and
  then of the round — 47 of them over 44.8 s at 1500 m on Babylon's bake, with
  the player watching. `Game.bakeWait` holds `loading` — a step where nothing
  simulates and the frame is still drawn — until
  `ReflectionSystem.bakePending` reaches 0, and hands the building card the
  progress figure it never had. It moves the cost rather than removing it.
  **A queue that cannot drain must not hang the card**, so the wait gives up
  on a stalled probe count or a backstop clock and lets the remainder land in
  the round. **A pane whose probe has not baked yet is not a bug and needs no
  wait**: a cube born zeroed is alpha 0 everywhere, which is the analytic sky a
  pane shows before any probe has claimed it — the state the map editor's build
  left every pane in permanently. See [`docs/states.md`](states.md).
- **`radius` (800 m) is the only term in the bake priced on the map's SIZE.** A
  probe draws the world within 800 m of it, measured to the NEAR SIDE of each
  surface's bounding sphere: `distance - radiusWorld`, which is what keeps a
  landform in, because the rim, the ridge rock and the terrain patches are
  single surfaces with enormous radii whose centres are nowhere near anything.
  A scatter instance keeps its own sphere, where Babylon's list held the BLOCK
  it was merged into, so the two differed only at the 800 m edge — past the
  fog on every map but Cinderhaven. On a fogged map of any size everything it
  drops past `fogEnd` was already drawing as flat fog colour against a sky
  whose horizon is `fogColor`, and 800 m is past the `fogEnd` of every
  shipped map but one (Sarab's 560 included, whose 1,273 m diagonal is not).
  **Cinderhaven is the exception**: 1500 m of play, a 2,121 m diagonal and a
  `fogEnd` of 1,250, with see-through glazing on it (the shophouses'
  shopfronts), so it is the one shipped map where a probe can drop something
  the eye would still see — the horizon hole described below, under some fog.
  It is the smallest of the levers wherever it has been measured: on the 900 m
  proving ground it took a probe's list from 928 meshes to 864, which is 7%.
  What it is really for is a map whose PLAY square is 1500 m, where the probes
  are spread over the whole of it rather than over the middle 900. What it
  costs is §10's objection, which has not gone away: a culled surface does not
  fade, it vanishes, the cube's alpha goes to 0 and the shader fills that with
  sky. On an unfogged map bigger than 800 m that is a hole at the horizon of a
  picture of a street, and it is the price of the map being larger than the
  bake can hold.
- **`poolBudgetMiB` (160) caps the probe COUNT, and it is stated in memory
  because memory is what it protects.** The count is the map's glazing rather
  than its size, so it has no natural bound: past the budget, glazed blocks are
  grouped in twos, then fours, until the pool fits. A probe is 512 KiB at the
  shipped face size and the pool is never destroyed, so 160 MiB is 320 probes
  — Coldharbour asks for 40 and the 900 m proving ground for 265 (133 MiB), so
  **nothing in the tree groups anything today** and this is a bounded worst
  case rather than a live lever. **It stops being one somewhere between 900 m
  and 1500 m**: regenerated at 1500/0 the same ground asks for ~500 glazed
  blocks and comes back at `perCell` **2**, 250 probes, which is the first
  grouping anything has ever measured (`ENGINE_UPGRADE.md` S5c). What that
  costs the picture has not been looked at, for the reason the enclosure note
  below gives. What to know before raising it is the enclosure rule below: a
  probe drops every block it SERVES out of its own bake, so a cell of four
  blocks is a probe with 96 m of city missing from the middle of its cube.

**The probe stands at the centre of the glass it serves.** That puts it inside
the shaft of a tower's wrap-around curtain wall and exactly ON the plane of a
flat shopfront, and both are right for the same reason: a pane only ever
reflects the hemisphere in FRONT of it, so all that matters is that the probe
sees out in every direction its own panes face. For the shopfront that is free
— the office behind it is behind the probe too. For the tower it is what the
enclosure rule below is for.

Six things about it are load-bearing:

- **A probe's bake leaves out whatever ENCLOSES it, and it asks the BLOCK KEY
  rather than measuring anything** (`ReflectionSystem`'s `exclusionOf`). A
  surface is dropped from a probe's faces when its block is one of the blocks
  that probe serves — `BlockMerge` and `PaneBlocks` file under the same key,
  so a glazing group and the world it is glazed onto agree on which building
  they are for free. Measured across the 37 probes of Babylon's bake: 2.1
  meshes dropped each, and cube coverage falls from 0.84 to 0.57 for a tower
  and from **0.99 to 0.68 for a parked car**, whose probe sits inside its own
  bodywork. It used to be a bounding-box containment test with a
  flat-receiver exemption bolted on, and both halves went at once when the
  albedo palette took the colour out of the merge key: the smallest thing a
  box test could then remove was a whole 48 m block, and a box test cannot
  tell a tower's probe standing in its own shaft from a water probe floating
  in open marsh inside the same block's extent — which is exactly what put
  sky in Greyfen's flood where the near treeline should be. The exemption is
  now kept by construction and needs no test: the terrain patches, the roads
  and the valley rim are not block-merged, so they carry no key and can never
  match one. **It takes a SET of keys**, because a probe past the pool budget
  serves more than one block; on every map in the tree the set holds one.
  **The cull asks the key as NUMBERS** (`PROBE_EXCLUDE`): each cluster record
  carries its surface's block (`blockKey` of `WorldSurface.block`, `NO_BLOCK`
  for the landform), the probe its cell, `perCell` and a bit per block it
  serves — and a scatter INSTANCE carries the block of the REGION the merge
  filed its copy under (`ScatterSet.blocks`), never its own place, since that
  is what Babylon's list dropped it with.
- **The bake draws no sky and no glazing, and the cube's ALPHA is what says
  so.** It clears to a transparent black and every cel variant but the glazing
  writes alpha 1, so a texel is 1 where the bake drew world and 0 where it saw
  nothing — which is exactly where the sky gradient above is what a pane should
  show. The shader composites on that alpha and un-premultiplies by hand, the
  same arithmetic and for the same reason as the Fresnel composite. The sky is
  left out because it is kilometres off and the box projection below
  would drag it around with the viewer; the panes are left out because a
  blended draw over a transparent clear comes back already multiplied.
- **The mirrored ray is parallax-corrected against the map's own extent**
  before it samples. A cube sampled with the raw ray behaves as if everything
  in it were infinitely far away, so the city in a pane would sit still while
  the player walks past it — a decal rather than a reflection. The box is not
  an approximation of anything: it is the boundary the four rim colliders
  already are, floor to tallest roofline.
- **The sample direction is flipped in Y**, and it is not a correction to any
  of the above. A cube face is stored top-down while a framebuffer is bottom-up,
  so a cube rendered into comes out mirrored about the horizon; Babylon says as
  much by giving a cube render target `INVCUBIC_MODE`, and its own reflection
  path spends `INVERTCUBICMAP` on the same line. Ours draws its faces upside
  down as every render target is, and every reader samples as that mode had a
  view sample, so the one flip serves both. Getting it wrong puts the
  pavement where the sky belongs, which reads as glass that is merely too dark.
- **Cubes are pooled and never destroyed**, like the bot rigs. A map with
  fewer glazed blocks than the last leaves the spare cubes holding the last
  map's picture, which nothing samples.
- **The map editor's build baked nothing** (until X5.3c deleted it), which was not a saving so much as the
  feature's own premise being withdrawn. A bake is affordable because it is a
  BUILD STEP over a static world, and the editor was the one place in the game
  where a build was not rare — every tier-3 rebuild would have bought another —
  and an editor build was Babylon's whole, which our bake draws none of. Measured on
  Babylon's bake, which an editor build skipped the same way: 40 probes over
  405 meshes in a round against 82 over 610 in the editor (`PaneBlocks` keys
  per PLACEMENT there), which came to one frame of ~300,000 draw calls after
  every param edit, add, delete or brush stroke. What the editor gave up was
  the city in its glass: a pane kept the material `MapBuilder` gave it, which
  held the default cube at strength ZERO, so it showed the analytic sky half
  and no more — the state a pane is in before any probe claims it.

The remaining approximation is that a probe serves a whole block: a pane
returns the right city seen from the middle of its own block rather than from
the pane itself. `graphics.reflection.strength` (0.9) is deliberately short of
1 for that reason — the last tenth is what lets a player catch it out by
walking along a frontage. The alternatives were a probe per pane (6,139 of
them) and a screen-space pass, which cannot answer the question the feature
exists for at all: a pane you are looking at reflects what is behind YOU. A map
with no glazing bakes no glazing probe; the default cube stays bound to the
glazing material regardless, because a `samplerCube` with nothing on its unit
is undefined behaviour rather than a black fetch.

**The Fresnel is deliberately NOT banded**, alone among the terms in this shader.
A band edge on a flat sheet is a contour drawn where the view angle crosses a
step and nowhere else, so it would slide across the glazing as the player walks —
exactly the artefact the rim light is gated off level surfaces to avoid, and for
exactly the same geometric reason. The water's fresnel is smooth and is the
precedent; the dither is what keeps the ramp from banding on its own.

**Glass is not outlined and casts no shadow**, and `MapBuilder` marks both on the
merged pane meshes. The shadow half is obvious once the pane is see-through. The
ink half is mechanical: Babylon drew an outline as an inverted hull BEFORE the
mesh and kept it out of a transparent mesh's own area with a stencil pass, and
this engine is built with no stencil buffer at all (`main.ts`, beside the
device's request), so the shell is not a ring around a pane but a dark plate
behind the whole of it. **That flag does one thing more under WebGPU than it
used to and it is not about stencilling at all: it picks the DEPTH FORMAT.**
False gives `depth32float`, true would give `depth24plus-stencil8`, and
`depthBias` is defined in a different unit for a float format — so turning
stencil on to get a ring around a pane would silently re-tune
`GLASS_DEPTH_UNITS` and both of the outline geometry rules below with it. It is
one flag and three measurements; `plans/webgpu-ref/depth.mjs` re-takes two of
them.
A window's frame is drawn by the mullion, the collar and the reveal, all of which
are geometry the ink finds on its own. See-through glazing writes no depth, so
`CelInk` never finds a pane at all — which arrives at the old rule that nothing
outlines a pane, by construction rather than by exemption.

**The receiver's depth is the raw clip z, and getting that wrong is invisible
as a shadow bug.** Under WebGPU `engine.isNDCHalfZRange` is true, so a
clip-space z is already in [0, 1]; `DirectionalLight.getDepthMinZ/MaxZ` return
0 and 1 there, which makes Babylon's `depthValuesSM` (0, 1) and the caster
metric its shadow-map shader writes `(position.z + 0) / 1` — the raw clip z.
`shadowVisibility` compares against exactly that and its range gate is [0, 1].
The GLSL form, `(clip.z + 1) * 0.5`, is correct under WebGL's [-1, 1] depth and
was carried through the WebGPU migration verbatim, where it is an error of
`(1 - z) / 2` — half the depth range at the near plane, zero only at the far
one. What it did was decide EVERY texel inside the window against the receiver:
a fragment on the focus plane sits at z ~ 0.51 and was tested as 0.76 against a
caster depth of 0.51. So the depth map settled nothing, no bias could reach it,
and what a player saw was not a missing shadow but a POOL OF SHADE that
travelled with them — the window's edge drawn as a hard line between everything
shadowed and everything lit, because the function returns 1.0 outside it. It
read as an art direction on the night maps and was unmissable on Sarab, where
the ground is bright sand and the window is 150 m of it.

**The shadow lookup is a FILTERED compare cut back to a hard line, and the
edge is a contour of a smooth field rather than a step on the map's grid.**
One plain compare puts the depth map's own texels on screen, and on a wall the
low sun RAKES one texel is stretched over many pixels, so the staircase becomes
the shadow's outline. `shadowTap` compares the 4x4 texels round the receiver
and weights them by a CUBIC B-spline (`shadowCubic`: four `textureGather`s,
each taken at the corner its 2x2 shares so the hardware's sub-texel rounding
cannot pick the next footprint over). That field is smooth, its 0.5 contour
runs through the staircase, and a smoothstep `fwidth(field) * edgePixels`
either side of 0.5 cuts it back to a line about a pixel wide at every
distance. So the flat bands still meet a two-level edge — the penumbra is a
pixel, never a texel — and what goes is the grid.

**It replaced four POINT taps rotated per pixel by a hash, and the rotation was
the artefact** (`reference-media/shadows.png`). Four taps give a five-rung
ladder and a random rotation picks a different rung on each neighbouring pixel,
which turns the staircase into noise rather than removing it: harmless while a
texel was a pixel or two, and a dotted band ten pixels deep down every buttress
and under every sill where one texel covers ten. A filter that is a function of
POSITION alone is the same on neighbouring pixels and has no noise to dissolve.
The fetch count did not move — four gathers where there were four samples.

**Cubic, because bilinear was tried and left a sawtooth.** Four bilinear taps a
quarter texel apart (half a texel was tried before that, and two tents half a
texel either side sum to exactly the 0.5 cut across a one-texel feature, so
every corbel's shadow became a coin toss) took the noise out and left the
contour scalloped a fraction of a texel deep along every diagonal, which a
raking sun draws out into regular teeth. The cubic is smooth to its second
derivative and the scallops go with it. What it costs is the smallest shadow —
a lone texel peaks at 0.44 and is cut — while a line one texel wide survives at
0.67. **Widening the footprint does not soften anything**: the cut takes the
softness back, and what is left is rounder corners and fewer small shadows.

**A map holds its depth from the FOCUS** (`SHADOW_MIDDLE`, `core/shadowWindow.ts`). The maps are
half-float, which is fine about 0 and coarse towards 1. Held from the light's near plane, as Babylon
held it, a depth where the player stands came in steps of 9 cm over the 180 m volume, and wherever a
shadow meets what casts it (under a sill, down a jamb, under an eave) its edge ran along one step
and then the next: a sawtooth, the size of the STEP and not of the texel, so a map eight times finer
drew the same teeth. Held from the middle of the volume it comes in steps of a centimetre within 20 m of
the focus and four at its ends, in the same bytes. Whoever writes a directional map takes it off
(`celDepth.ts`) and whoever reads one takes it off what it compares (`shadowTapW`, the volumetrics'
`litIn`).

**And each of the sixteen texels is compared at the depth the RECEIVER has THERE** (`shadowLean`): a
wall the sun rakes is a hand nearer the light at one of them than at the next. One depth for all of them
cuts the edge along the grid in finer teeth, and it is what the old margins were hiding: with the lean
followed, the bias is 1.2 cm where it was 5 and the facet offset 5 mm where it was 6 cm, so a beam's shadow
touches the beam, a window's bars cast on the glass, and a gable in the shade of its own eaves is dark
from the far map too, where it used to go dark as one walked up to it. The lean is one answer for every
map of one light and is worked out once.

Scored on the shadow term alone against a 1.5 cm map 120 m wide, 15 views a map, per cent of the picture:

| map | shade where there is none, before and after | none where there is shade |
| --- | --- | --- |
| Coldharbour | 0.010, 0.009 | 0.085, 0.026 |
| Harrowmead | 0.007, 0.007 | 0.068, 0.022 |
| Hollowmere | 0.005, 0.002 | 0.077, 0.014 |
| Kurenai | 0.043, 0.024 | 0.092, 0.038 |
| Sarab | 0.008, 0.015 | 0.181, 0.118 |

**The margins were tightened on BOTH maps because of the `low` rung**, which has the far one alone: with
the lean followed and the old margins kept, a gable that was half shaded by its own teeth came out wholly
lit, and no setting may brighten the dark. On `low` what is in shadow is now what it was on Sarab (2.28%
of the picture, though a strip under a cornice narrower than its 23 cm texel is gone) and more on
Harrowmead (30.03% for 29.88). It costs 0.03 to 0.05 ms at 3840x2160 on the RTX box. It adds nothing to
the crawl on a townhouse's framing (0.58%) and 0.05% on a row of mud houses, whose shadows are more.
What is left is the texel's own: a thin shadow a texel or two wide still waves, and a shadow drawn out
over the ground by a low sun is scalloped.

**And no filter fixes a texel that is too big, which is why the world's map
is TWO CASCADES.** Every map that lowered its sun widened `shadowWindow` to
keep the long shadows on screen — 185 to 240 m over 2048 texels, 9-12 cm a
texel — and on Coldharbour's chapel (`reference-media/shadows2.png`) the best
contour through a 10 cm texel stretched over a dozen pixels still wandered a
fraction of it either side of the true line: every buttress and jamb a
squiggle. `ShadowSystem` therefore draws the same casters a second time into a
NEAR map, `CONFIG.graphics.shadows.nearWindow` (48 m) at the rung's `near`
(2048 on `high`, 1024 on `medium`, none on `low`) — **2.3 cm**, the same
texel snap, back faces, bias and `hold`. `shadowVisibility` lays it over the
far map by its own edge weight (`shadowTapW`), so the far map ramps to lit at
ITS edge as every map does and crossing the near window's boundary is a coarser
texel taking over, never a shadow ending. Off is the lit 1x1 seen through
`nearOffMatrix`, which maps every receiver OUTSIDE the window — the far map's
off matrix maps to the middle, and here that would read as a near map saying
lit over everything the far one shades. Checked as a containment test first:
at a 200 m near window the frame matches the far-only one to the dust motes.

**What the near map showed is that the far map had been INFLATING small
shadows.** A 6 mm reference (24 m at 4096, a millimetre-scale offset) drew the
chapel's jamb stones, string course and eave corbels as the thin slivers a
raking sun actually makes; the far map's 10 cm texels had smeared each into a
chunky band, and that band is what wobbled. So the near map dropping them is
the correct answer, not a regression. **The near map's facet offset is sized to its TEXEL**
(`nearNormalBiasTexels`, 0.6 of one, 1.4 cm on `high`): 6 cm on a 2.3 cm texel carried the
sample past every thin caster, and 3 cm past a window's bars. Cost on the Windows box: a forced
near redraw every frame put ~0.1-0.2 ms on the CPU side of `scene.render`
(Coldharbour, 16 casters, 263k triangles), and in play it redraws only when the
held focus moves.

**The cut needs a derivative, so `shadowTapW` has no early return before it**:
the volume's edge ramp already answers lit outside the window, and every
consumer carries `DISABLE_UNIFORMITY_ANALYSIS` for `band`. The lamps' atlas
(`localLayer`) takes the same cubic (one bilinear gather on the one-tap rung)
but a FIXED cut, because it runs inside the light loop behind per-pixel early
returns where a derivative is not defined, and it clamps two texels inside its
tile so the 4x4 never weighs a neighbour's face.

**A frozen vantage holds NO shadowed pixel until the window is pushed to it, and
the reading that comes back is 0.000% on every map.** The shadow window follows
the player, `updateWorld` does not run under the deploy lid the reference poses
are taken from, and outside the window `shadowVisibility` returns FULLY LIT — so
a camera teleported to a vantage is looking at a lit world and every shadow
measurement reads as a kernel that does nothing. `g.shadows.update(cam.position,
g.mats)` before the grab is the fix — it re-centres the window once the camera
has moved past the rung's `hold`, which a teleport always has — and the
control that proves it landed is setting the darkness term to zero: if THAT
comes back 0% too, then nothing is being measured.

**Grass and water sample that same depth map, and they are not cel materials.**
They reproduce the cel lighting model in their own shaders and went without a
shadow term entirely, which showed as a cottage's shadow stopping dead at the
edge of a grass rect and at the waterline. The lookup and the band function are
shared so all three sample one depth map with one kernel — the WGSL includes
`celShadow` and `celBand`, taken by all three. Both read the frame's shadow fields
and textures, as everything of ours does (`BABYLON_EXIT.md` X4.6c and X4.6d retired the
registry of non-cel materials that lived in `ShadowBindings`). Water
offsets its shadow sample along the FLAT up-vector rather than the wave normal,
for the same reason the cel shader offsets along the facet rather than the
bumped normal — the relief is a fiction, and the shadow must not move with it.

**Every surface shader dithers its own output, and the grade is the wrong place
for it.** The chain is 8-bit (`rgba8unorm` targets), so the scene is quantised the instant it
lands in the frame's render target, and the fog and mist ramps are shallow enough to
cross a quantisation step every few degrees of screen — measured at contours
nearly **seven pixels wide** on a plain village wall. `shaders/Dither.ts` adds
one LSB of triangular noise immediately before `fragmentOutputs.color` in the
cel, grass and water shaders — registered as the `celDither` include — which
takes those contours to ~2 px. It is deliberately *not*
in `PaperGrain`: that pass is detachable by a player setting, so the banding is a
**grade-off** artefact, and the grade-off frame is the one a pass inside the
grade cannot reach. **The old screen grain happened to be a ~10 LSB dither
wherever it was attached, and the paper is NOT** — measured on Hollowmere, the
paper moves 0.7/255 RMS in the darkest band and 5.5 in the brightest, and the
lit sheet below is what put the dark end there deliberately. That changes
nothing: the dither was never in the grade, and the fix is at the source. The skies drawn in
code have long clean ramps in them, and each is dithered where it is drawn.

**The scene has no Babylon light at all since `BABYLON_EXIT.md` X5.3d.** A
shadow map's light only ever defined a shadow camera, and every map's holds
where it points and stands as a plain pair (`ShadowLight`): the bodies' since
X4.1c (`BodyShadows`), the world's four since X5.3d (`ShadowSystem`'s
`MapLight`, with its window's side beside it), when the `DirectionalLight`s
went with the `ShadowGenerator`s they framed — which drew the map editor's
build's maps alone after X3.6a, our renderer drawing every round's ("Our
renderer's frame"). The cel fragment shader samples
both depth maps as one hard two-level term gating the key light. The world's
window follows the player (texel-snapped, re-rendered only when the snapped
focus moves), and its casters are the map's merged static surfaces the
handover holds every round (`BlockHandover`'s `PASS_CASTS`: nothing flat with
`metadata.noShadowCaster`, nothing blended), read by `shadows.setCasters()`.

**Where a window STANDS is `core/shadowWindow.ts`** — one texel snap every map
places itself with, because two copies of it is two maps looking at two places
off one focus.

### The world's map records BACK faces, and the foliage has a map of its own

**The world's depth map stores the FAR side of every caster**
(a generator's `forceBackFacesOnly`, `WorldDepth`'s `"back"`), and its bias is **1.2 cm, stated in metres**
(`CONFIG.graphics.shadows.bias`, converted to normalised depth by
`core/shadowWindow.ts`'s `depthBias`). It used to store front faces with a bias
of 0.0035 of normalised depth — **63 cm** over the 179 m volume, a number nobody
would have chosen in metres — and every metre of a bias is a LEAK: a receiver
within that distance of its occluder, along the light, tests lit. At Greyfen's
28-degree sun that was a lit band ~30 cm deep under every eave, with a
saw-toothed shadow edge below it that was the bias contour drawn across a depth
map stepped per texel, not the roof's outline. It was that big to hide ACNE on
roofs, which is a front-face map comparing a lit surface against its own depth.
A back-face map compares it against the far side of its own wall or roof
instead, a thickness behind it, so there is nothing to hide. Measured over every
committed vantage and three roof views on five maps: the change is darker
pixels (leaks closing) and **no roof went lighter by more than 0.1% of a frame**.

**What it asks of the casters is that they are CLOSED.** Every piece the kit
builds is — boxes, capped cylinders, the gable prism. An open sheet in the
caster list would record only the side facing away and cast from there.

**The sample is offset TOWARD the light, whichever way the facet faces**
(`shadowVisibility`). On a face turned away from the key, the facet normal
points away from it, and a back-face map records that very face — so offsetting
along the normal steps the sample behind the surface it came from. The light's
travel direction is row 2 of `lightMatrix`, so the flip needs no new uniform in
any of the three consumers.

**THE TRANSLUCENCY TERM IS THE ONE THING THIS BROKE, AND WHY IS WORTH KNOWING
BEFORE TOUCHING EITHER.** A pine's lit rim and a broadleaf's backlit glow were
never a rule: they were the 63 cm leak letting the back of a crown test lit near
its lit face. A back-face map cannot say how much crown the light crossed —
a face turned away from the key IS its recorded surface — so with back faces
alone every shaded face tested lit and the crowns went blotchy (the blotches
being the back surface's own acne, invisible under the key's zero and visible
to this term alone). An edge rule on the facet cosine was tried first and
failed on the broadleafs, which are BOXES: a box face has one cosine, so at a
14.5-degree sun almost every shaded face read as the deep middle of the crown.

**So the foliage has a third map** — `ShadowSystem`'s own second light and
map, over the same window and focus, recording the FRONT faces of the
translucent SOLIDS and nothing else (`CelMaterialFactory.isSolid`: a
`TranslucencySpec` that states a `depth`). A solid's translucency is lit where
the face lies within `depth` metres behind the first lit foliage along the
light, AND the world's map says nothing else is nearer than that same allowance
— the loose gate, so the back surface's self-comparison always passes and a
wall between the tree and the moon, metres nearer, still does not. A sheet (an
awning) states no depth and keeps the surfaces' own shadow term.

**An ash's or a maple's LEAF is in none of these maps, and a shape in no picture casts
for it** (`crownPart`'s `cast`, `clumpShade`, both in `props/crown.ts`). Its patches lie a few
centimetres off one another, which is the world map's bias, so a patch that cast
would record itself a hair in front of the one behind it: the lit side of the crown
breaks into specks, and into stripes a texel wide where two cross at a shallow
angle. No bias separates surfaces that close — and a patch is an open sheet, which a
map of back faces has no answer for. So each clump holds a closed ball of points and
hollows marked **`shadowOnly`**: `BlockHandover.takeShade` hands it to
`WorldBlocks`' SHADE group, positions and nothing else, which `WorldDepth` draws and
no view does. **It stands INSIDE the leaf, points and all**: a point's own back face
is nearer the sun than the clump is, so one reaching out past the leaf shades the lit
side. The thickness map holds nothing of either tree, so the light comes through its leaf
wherever no other clump stands in the way. The bamboo's leaf is the same, over a closed
lozenge a branch (`pod`); its culms cast for themselves.

**`depth` is 1.5 m and not 0.63, and the difference is the map, not the trees.**
At 1024 texels over a 200 m window a pixel is ~20 cm, and a cone's steep side
changes depth by half a metre or more across one; the four taps read the
nearest of those. 0.63 at 1024 left the crowns darker than they shipped; 2048
matched at ~1.0 m; 1024 matched at 1.5 m for a quarter of the memory. **Raise
the map and the allowance comes DOWN with it** — they are one setting read
against the reference, not two.

**What it costs**, measured on the Windows box with both maps forced to
re-render every frame, frame limiter off: **~0.04 ms a frame on Coldharbour**
(10 foliage casters in the window) and **~0.13 ms on Harrowmead** (58). Those
are 2% and 7% of a bare scene-render frame of under 2 ms, and a real round's
frame is several times that. The map is 1024² half-float RGBA, 8 MB — 2 MB since
X3.6a, ours being one half-float channel, beside a 4 MB `depth32float`
attachment it shares with the lightning's map.

### The bodies' map: why soldiers and hulls have one of their own

**A rig is not a caster in the world's map and never will be.** That pass
re-renders only when its texel-snapped focus MOVES, which is the whole reason
~150 static casters are affordable; one animated caster in its list turns it
into a per-frame redraw of the village. So the bodies got a second map
(`systems/BodyShadows.ts`), re-rendered every frame, carrying soldiers and hulls
and nothing static. **Since `BABYLON_EXIT.md` X4.1c it is OUR renderer's in
every state** (`render/BodyShadowMap.ts`, "Our renderer's frame" below):
`BodyShadows` decides everything and draws nothing.

**It buys two things beside the shadows.** Its window is sized to the BODIES
rather than to the map — 48 m over 1024 texels is **4.7 cm** against the world
map's 5.4 at a quarter of the area, so a body's shadow is drawn finer than the
wall it falls on. And it can cull front faces without the world having to.

**ONE DRAW CALL carries every body in the game**, because every proxy is an
instance of one unit box: a soldier is twelve instances and a hull is one. So the
pass costs the same at 8v8 and at 24v24, and what scales is the matrices.
**A hull's instance is its collider box off the HULL's own fields** — `pos`,
`yaw` and `present`, composed as the body node composed them (`hullFrame.ts`'s
`hullBodyToRef`) — never its mesh, under the moon and the lamps alike
(`core/proxyBoxes.ts`), so how a hull is DRAWN never reaches its shadow.

**A soldier's twelve boxes are `RAGDOLL_BONES`, and that is load-bearing rather
than convenient.** They are already measured against the drawn geometry ("the
glove trimmed off the end") and already hang off the joints the pose drives, so
the shadow follows a crouch, a stance, a turn and a RAGDOLL for free —
`RagdollSystem` poses those joints off Havok's pose arrays (`Joint.pose`) and
the shadow goes with the corpse without `BodyShadows` knowing physics exists. Each rig's joints are
composed FRESH for its boxes (`ProxyBoxes.writeRig`, `JointTree.compute`). A hand-authored
capsule would have been a pill sliding along the ground under a walking body,
which is the artefact the blob disc already is.

**BACK FACES ONLY (Babylon's `forceBackFacesOnly`; our pipeline culls the faces
that dropped), and without it every soldier and every hull is a black cut-out.** A proxy box ENCLOSES what it stands for, so a body's
own visible surfaces are inside their own caster: recording front faces puts
every one of them behind the depth it is compared against. Recording the far
side instead makes a surface inside the box test LIT and the ground behind the
body test shadowed, and the boxes are closed and convex so there is no case
where that is approximate. Limb-on-limb self-shadowing survives it and is
wanted — an arm's box is in front of the torso, so its back face still is.

**The blob discs STAY, and they are the contact term now rather than the whole
shadow.** What back faces give up is the few centimetres between a boot's near
and far faces — exactly where the eye looks for the body to be touching the
floor — so the pair is what a renderer normally spends an ambient-occlusion term
and a shadow map on. Suppressing the disc where the cast shadow covers the same
body would put that gap back. **It is drawn from above, the floor's side, since
`BABYLON_EXIT.md` X4.6e** (the owner's decision of 2026-11-05): until then the disc
faced DOWN on a back-culled material, `CreateDisc`'s front being its -Z, so from
above it owned no pixel and from below it showed, which X4.6a's review measured.
It faces up now, culls its back as it always did, and from below draws nothing.

**None of its numbers transfer from the world's map**, which is the mistake to
avoid when editing either: the tap radius is in UV and a UV texel is
`1 / mapSize` (1/1024 against 1/2048), and the bias is 13 cm against the
world's 1.2 — both in metres now (`depthBias`), so a number copied across at
least means the same distance, but the two maps have different reasons for
theirs. Copying the tap radius across is still a 2x-wide kernel — a soft shadow
floating off its own body. `bodyShadowParams`
carries its own pair; the DARKNESS and the facet offset are not restated,
because a shadow is a shadow whichever map resolved it and the offset is a
property of the receiver.

**The two terms combine with `min`, in LIT space, before the darkness mix.**
Either occluder is enough; each map answers lit outside its own volume and ramps
back over its own `edgeFade`, so neither boundary can darken past the other.
Multiplying two 0.15 terms would give 0.0225, which is a black hole where a
soldier stands in a doorway's shadow. Moving the darkness mix out of the tap to
allow that is exactly equivalent rather than nearly — `mix(dark, 1, x)` is affine
in `x` and fixes `x = 1` — so a frame with nobody in it is unchanged.

**The consequence is that on a map already in shadow the body term measures
ZERO, and that is the right answer rather than a broken one.** A/B'd on Greyfen
— a jungle valley whose canopy puts nearly the whole frame in shade, measured as
98.8% of pixels moving when the world's casters are removed — switching the body
casters off changed **nothing at all**. Empty the WORLD's map first and the same
A/B reads 0.38% of pixels at a localised mean of 14.5/255 where a body stands.
Anyone measuring this on a shaded map needs that discriminator or they will
conclude the feature is inert.

**What does not cast.** The LOCAL PLAYER, who has no rig to read in first person;
they keep their contact disc. And a FLYING hull far enough up that its shadow
lands outside a 48 m window — a gunship 40 m up throws 150 m along a
14.5-degree sun, which no window a client can afford contains. It casts when it
is low, which is when a player is under it.

**Measured cost, Sarab at 1920x1080 with 47 bodies staged inside the window (246
instances — the `maxBodies` cap of 24 bodies plus six hulls), three interleaved
passes of 6 s**: mean frame 7.824 ms as shipped, 7.763 with the pack stubbed,
7.771 with the pass unscheduled. So the CPU half reads 0.061 ms and the whole
pass 0.053 — **under a tenth of a millisecond at the worst roster in the tree,
and at the edge of what that instrument resolves** (the per-pass spread is
comparable). Read it as free and re-measure before believing any figure smaller
than the spread.

**The depth pass draws only the casters standing in the window, and has to do that
culling itself** — on the GPU over the light's frustum since X3.6a
(`WorldDepth`), and on the CPU for a generator until X5.3d deleted them. Babylon
culled nothing off an explicit `renderList`:
`ObjectRenderer._prepareRenderingManager` dispatches every enabled, visible mesh in
it, so the pass was submitting the whole village on every re-render — 314 casters and
79k triangles against the ~150 that can reach a 110 m window.
`ShadowSystem.cullToWindow`, hung off the generator's `getCustomRenderList`, was the
fix, and it was **lossless rather than a quality trade** — as the GPU's is: the light is orthographic,
so a caster's shadow lands at its own position in the light's plane and a box test
there cannot drop anything that could have darkened a texel.

**The window's size is the MAP's, not the config's** — `CONFIG.graphics.shadows.
frustumSize` (110) is only the default, and `EnvironmentSpec.lighting.shadowWindow`
is the override (Coldharbour: 200, Sarab: 240). It had to become one when a map
lowered its sun: shadow length is `h / tan(elevation)`, and the same 40 m tower
throws 25 m at 58 degrees and 90 m at 24. **Outside the window
`shadowVisibility` is fully lit, and the last `CONFIG.graphics.shadows.edgeFade`
of the volume is what stops that being a LINE** — the whole term ramps back to
1.0 over the outermost tenth of the box, on all three axes at once, so the
boundary is a gradient the eye takes for distance haze. Measured on Sarab
standing on open sand: before the ramp, full shadow to 74.8 m across-sun and
nothing at 74.8 m — the same number three times, which is what a step reads as;
after, full to 97.3 m, half at 108 and gone by 120. **What the ramp does not do
is decide where the boundary IS**: that is still the window, and a map whose
window ends inside ground the player can see just gets a smoother transition in
the wrong place. Both halves are needed, which is why Sarab's window moved with
the ramp landing.

Two consequences of the geometry, both easy to get backwards. The window is a
square perpendicular to the LIGHT, so its ground footprint stretches by
`1/sin(elevation)` along the sun's azimuth — which means a low sun improves the
along-sun reach for free, and along that axis it is `depthRange` rather than
`frustumSize` that binds. And the price is texel density, `frustumSize /
mapSize`: 5.4 cm at 110, 9.8 cm at 200. The four-tap kernel is sized in TEXELS
so it still cancels the staircase, but the range over which an edge is sub-pixel
scales with it. `mapSize` stays global — the rung's, and raising it is four
times the fill on a pass that re-renders whenever the snapped focus moves.

The count above is Hollowmere's; note both numbers move with the window, since a
200 m square straddles roughly twice the 48 m blocks a 110 m one does.

**The blob shadows do not probe for the player's ground; they are handed
`Player.floorY`.** `Player.probeGround` was a whole-scene ray pick — 1,775 meshes
walked and 758 solid colliders tested for one number — and `ShadowSystem` used to
cast the identical ray for the identical body on the same frame. The probe is
analytic now and the field survives it: two callers re-deriving the floor are two
opinions about where it is, however cheap each one is. Anything wanting the floor
under the player reads that field rather than probing again.

**Every camera tail places every body's blob, a driver's included**
(`Game.updateSceneForCamera`): a tail that skips them leaves each disc lying where its
soldier last stood. Only a body that is DRAWN has one (`rig.enabled`), so a crewman in a
hull and a body past the draw distance have none, and nor does a player in a hull.

### The shadow rungs: one setting, five maps

**`Shadows` is one setting over all five shadow maps** — the moon's world map
in two cascades (`near` is the rung's size for the finer one, absent on
`low`), its foliage and bodies maps and the lamps' atlas below — and
`?shadows=` overrides it for a session on `?gi=`'s terms. The rungs are two tables,
`CONFIG.graphics.shadowTiers` (the moon's three) and
`CONFIG.graphics.localShadows.tiers` (the lamps'), and they must name the same
rungs because `ShadowRung` is derived from the first and indexes the second.

**`off` is a rung and never a SETTING** (`ShadowQuality` is every rung but it).
A map with no shadows has no dark corner in it, so a player offered `off` is
offered sight of whoever stands in one: measured as the median of a frame
(0-255), a dark Hollowmere cottage went 22 to 50 and Greyfen's forest floor 47
to 69 with the maps off, where `low` read 19 and 45 — as dark as `high`, and only
coarser. So a stored `off` reads back as `low` (the `retired` half of its codec;
a desktop's default is `high`, which is the wrong answer to a player who was
buying frames), and **`?shadows=off` is refused in a SERVER's round**
(`UrlOverrides.shadows`), staying what prices the others in the page's own match
and the benchmark. Whose round it is moves the answer, so `Game.applyShadows` is
asked at every build as well as on a change of setting.
A fresh install on a coarse pointer gets `low`, on `defaultGiQuality`'s test.

**A map that is OFF is a bound 1x1 LIT texture, never an absent one**
(`TextureMaker.lit`, `ShadowBindings.lit`; `core/shadowWindow.ts`'s
`litShadowTexture`, a `RawTexture`, until `BABYLON_EXIT.md` X5.4d made it ours
as Babylon made it): every `celShadow` consumer
declares every shadow sampler, and a declared sampler with nothing behind it is
a bind group that fails to build. It is 8-bit RGBA on purpose — 255 reads back
as depth 1.0, past every receiver, and a 32-bit float is not filterable under
WebGPU. A rung change re-makes a map of ours at its new size, owed a draw (a
generator was REBUILT and handed the casters again until X5.3d); a map whose
size did not move is left alone. Before the first map hands our renderer its
casters every map is the lit 1x1.
**The sizes start at -1, not 0**, because 0 is off's own size and a first
`setQuality("off")` that compared equal to it bound nothing at all — measured,
every cel material's bind group failed and the round never left `loading`.

What each rung spends, and why the phone's is shaped the way it is, is argued
on `shadowTiers` in `config/graphics.ts`.

**The static maps follow a HELD focus, and the rung says how far it may lag**
(`shadowTiers[q].hold`, `ShadowSystem.held`). The texel snap was meant to make
the world's depth pass a rare event, and in play it never was: the focus stands
8 m out along the view, so one texel of it is 0.38 degrees of turn and the pass
re-rendered on 97.5% of frames. Holding it until the live
focus has drifted past `hold` takes that to a dozen redraws a second while
turning, and **costs no shadow**: every window the snap allows is a whole
number of texels from every other, so a held one is a window the map would have
drawn for a focus a metre away. What does move is the window's EDGE, by up to
`hold`. **Only the two static maps are held** — the bodies' map follows the
live focus and redraws every frame, and must, because what it draws moves.

| desktop, 1080p, high, live round, turning 90 deg/s | redraws/s | tick, Hollowmere | tick, Coldharbour |
| --- | --- | --- | --- |
| hold 0 (before) | 232 / 127 (every frame) | 2.52 ms | 4.59 ms |
| hold 1 m | 12 | 2.18 | 4.17 |
| hold 2 m | 6 | 2.24 | 4.20 |
| hold 4 m | 3 | 2.22 | 4.37 |

Three reps per arm interleaved in one process; the GPU frame did not move
(2.7 / 2.3 ms either way), so on this box the whole saving is CPU. The picture
was checked as frozen frames (`plans/webgpu-ref/harness.mjs`'s `freeze`) with
the window lagged 1/2/4 m forward, back and sideways against an exact one, on
Hollowmere and Greyfen: the differences are single pixels at shadow
terminators and in the palm crowns' translucency — the depth's rounding, which
every move of the old window already re-rolled — at 0.04-0.37% of pixels
against a 0.03-0.18% control.

There is a third path worth knowing about: `cameraSys.forward` is built from
`aimYaw`/`aimPitch`, which **include the aimed hold sway** (bob and the view
punch are excluded — they move the rendered camera only). So a player standing
perfectly still and holding ADS still has a continuously drifting focus, and
still re-renders every frame. Hip fire while standing still is the one case
where the optimisation genuinely engages.

### The lamps' shadows: one atlas, split by refresh rate

`systems/LocalShadows.ts`. Before it the sixteen point lights had no shadow map
at all — their only occlusion was the volume's per-probe visibility bit
(`giPointVis`), 2–3 m coarse, blind to bodies, and gone with bounce light off.
It still answers for every slot the atlas does not hold.

**One atlas, because there is no binding left for a map per light.** The cel
shader's heaviest variant (a ground texture with its bump) bound twelve
textures against WebGPU's default sixteen before it — the atlas is the
thirteenth and the lightning's map the fourteenth; the glazing variant, which
swaps those two for its reflection cube, is at thirteen. So every shadowed lamp is reached through ONE texture: a
point light is six square cube-face tiles, a spot is one, and `celShadow`'s
`localLayer` picks the tile off the slot's base and the face the receiver is
on. **The face order (+X −X +Y −Y +Z −Z) and each face's frame (`faceFrame` /
`localUp`) are written twice, in `LocalShadows` and in the include, and must
agree** — a mismatch is a shadow drawn on the wrong side of the lamp.

**The lamps are split by REFRESH RATE, which is the moon's rule.** A FIXTURE
(`lighting.add`, `shadow: "fixture"` by default) has a STATIC layer — the map's
real world casters, culled per face to the light's frustum — baked once and kept
while the light holds its tiles, and a DYNAMIC layer of bodies and hulls,
redrawn every frame, only while one is within reach. The shader takes the `min`
of the two, exactly as the moon's world and body maps. A light that MOVES
(`moving`, and `blast` on the rungs with `transients`) has nothing static to
keep, so all of it is dynamic — and it is affordable because a moving light's
casters are PROXIES: collider boxes, `rayGroups` struts, `RAGDOLL_BONES` and
hull boxes (`core/proxyBoxes.ts`), all thin instances of one unit box. **Every
dynamic tile in the frame is ONE draw**, whatever it holds. The phone rung
bakes its fixtures from proxies too (`meshes: false`) and holds its dynamic
tiles for two frames (`every`).

**One pass fills many tiles because the projection is not a pass's own.** The
depth vertex stage builds the face's own perspective and then SCALES AND
OFFSETS clip space into that face's tile of the atlas — affine in `w`, so it
commutes with the divide — and the fragment stage discards whatever fell
outside the face's frustum, the per-tile clip the hardware can no longer do. A
proxy's instance names its tile; a static bake is one pass per face with the
tile as a value of its own, up to `staticFacesPerFrame` a frame.

**The atlas is OUR renderer's** (`render/LampAtlas.ts`, since X3.6b in every
round): every tile a pass writes is cleared first, by a copy, and nothing else
is ever cleared, a static tile surviving every pass that does not redraw it —
off decisions that stay here (see "Our renderer's frame"). Babylon's own path,
a render target with its clear replaced, a sheet of one quad per tile drawn at
depth ALWAYS to reset the flagged tiles, a material per static face in flight
over a list of meshes picked by bounds and the proxies as a thin-instanced
`localShadowProxy`, drew the map editor's build's atlas alone after X3.7b,
cleared itself once at the boot, and went at `BABYLON_EXIT.md` X5.3d.

**A tile stores RADIAL distance over the light's range, from BACK faces**, and
the receiver is offset along its true facet toward the light — the moon map's
two rules, for its reasons. `nearClear` (0.35 m) is every face's near plane
and the proxy gather skips any box the light stands inside: a lantern is in its
own housing, and recording that as an occluder puts the whole light out.

**A facet turned AWAY from a lamp is occluded, and the lookup says so without
reading the tile** (`pointLocal`). The moon never needed this rule because its
term is zero on such a face anyway; a lamp's is not — `0.25 + 0.75 * band(ndl)`
gives every face in range a quarter of the lamp — and a back-face tile records
that very face, so it tested LIT unless something stood nearer the light. The
symptom was the far side of a solid wearing the shadows of whatever stood
between it and the lamp: the smithy's forge put a quarter of itself on the
OUTSIDE of the front gable with the roof truss printed across the stone, and
the well's base took its own head frame's shadow on the side facing away from
the lamp behind it. Every caster is closed, so the answer is always
"occluded". It holds only where the ATLAS answers; a slot on the volume's
visibility keeps the floor on its far faces, which the probes' coarseness
already bounds.

**A slot is published only once its layer is DRAWN** — a static layer when its
last face is queued (the queue is drawn in the same frame, before the main
pass), a dynamic one after its first pass. Until then the slot keeps the
volume's visibility, so a lamp walking into the shadowed set does not blink.

**The lookup is only asked INSIDE a light's range.** It was first asked for
every shadowed slot on every pixel, and on Hollowmere that alone was the whole
cost of the high rung.

**Ranking.** Of the slots `LightingSystem` filled, moving lights outrank
fixtures (a moving shadow is the one being watched, and a fixture's is the one
cheaper to lose), then distance past each light's own reach; a light already
holding tiles keeps `keepMargin` metres of preference so two fixtures either
side of the eye do not trade a static cache every frame. A light the atlas
cannot fit is not shadowed that frame — never a partial one.

**Cones.** `PointLightData.spot` makes a light a spot, and the cone is owed
WHATEVER the rung — `publish` writes every slot's cone before it asks whether
the slot casts. Grass and water read the same per-slot arrays, which
`ShadowBindings` hands out by reference and `LocalShadows` rewrites in place.

**What it costs.** Measured on the RTX box, uncapped, a lamp-lit street with
eight soldiers round the lamp and a moving spot walking beside it:

| map | rung | GPU frame | frame | draws |
| --- | --- | --- | --- | --- |
| Hollowmere | off | 2.55–2.70 ms | 2.93 ms | 187 |
| Hollowmere | high | 2.71–2.76 ms | 3.13–3.18 ms | 190 |
| Cinderhaven | off | 2.68 ms | 2.88 ms | 181 |
| Cinderhaven | low | 2.77 ms | 3.08 ms | 183 |
| Cinderhaven | high | 2.79 ms | 3.16 ms | 184 |

`LocalShadows.update` is 0.06–0.07 ms of CPU. "off" there has the moon's maps
off too, so the gap is the whole shadow budget, not only the lamps'. Nothing is
measured on a phone — `FINDINGS.md` 45. The Hollowmere rows (2026-09-23) predate
that map's re-lay on real ground (5806a24) and have not been re-taken.

### Lightning

`systems/LightningStrikes.ts`, a map's `EnvironmentSpec.lightning` (absent is
none; Cinderhaven's volcano is the one that has it). **A strike is a SCHEDULE
read off a clock, never a timer**: seeded off the map's id, and the clock is
the authority's in a match (`Connection.now`), so every client flashes
together and nothing crosses the wire. It is pushed from `tick` in every
state — weather does not stop for a menu. **The one thing that stops it is a
world that is HELD**: offline, the strike clock does not advance under
`Game.worldHeld`, because the pause that holds the world also suspends the
audio context, and strikes raised under it queued thunder against a frozen
`currentTime` that all fell due on the resume, over the voice cap.

**A flash is a SECOND KEY with a depth map of its own, and the moon never
moves for it** (`ShadowBindings.setFlash`, `ShadowSystem.flash`,
`celShadow`'s `flashLight`). The map is the world's casters drawn ONCE along
the strike on the frame it starts — render-once, back faces, its own window
round the moon's focus, at most 1024 texels — and the term is banded like the
key and black between strikes, which is its early-out. It costs one texture
binding, which is why it was not the first design: the flash used to TAKE the
key's direction for its length and re-aim the moon's maps along it and back.
That was two re-renders a strike, a moon lit from the wrong side for the whole
of the envelope's 0.4 s tail, and moon shadows visibly snapping back after the
flash had gone — which is what a player saw. The flash's own colour and
direction are held BY REFERENCE (like the key's, which `setEnvironment` now
copies into rather than replaces), so nothing is walked per frame. Bodies are
not in the flash's map: a strike is half a second, and the moon's body map
still shades them. On the `off` rung the map is the lit 1x1 and a flash lights
without shadows.

The rest of the flash: the volume's reserved `giExtra.y` is now the SKY FILL —
`giSkySeen` reads the probes' own sky visibility, so a street goes white and
the parlour off it does not (with no volume, everything counts as seeing the
sky); the whole sky is lifted by it (`Sky.setFlash`). Thunder is `Sfx.thunder`, synthesized, delayed
by the distance at the speed of sound (queued, not scheduled — `docs/audio.md`).

**The schedule is cut into EPOCHS and a clock SEEKS into one, never replays to
it.** Online the clock is the authority's epoch time in seconds (~1.8e9), and
the first version replayed the sequence from zero on the first frame of a
match: fifty million strikes, ~6 s of frozen client on the desktop. Each epoch
(`EPOCH`, 600 s, or eight of the map's longest intervals) is seeded from the
map's seed and its own index, so every client lands on the same strike from
the clock alone, and a clock that steps either way costs one epoch's strikes.
A strike's identity is its `at`, so a seek that lands mid-flash raises its
thunder once and not again.

### The light slots

Lights come in three flavors: static fixtures (`lighting.add()`, registered by
`MapBuilder` from a builder's `LocalLight` list or a scatter prop's entry in
`SCATTER_LIGHTS`), transient pulses (`lighting.pulse()` — muzzle flash), and carried
lights (`setCarried()`/`removeCarried()`). Transient and carried lights always get a
slot; static fixtures compete nearest-first. **That is why bot muzzle flashes are
budgeted**: 16 bots firing would take all 16 slots with transients and black out the
village's lanterns, so a bot's shot — which reaches the page as a `fire` event
like anybody's, offline as in a match — only has its flash position recorded
(`Game.drawNetShots`, into `netFlashes`), and
`Game.spendMuzzleLightBudget` spends `CONFIG.lighting.muzzleBudgetPerFrame` on the
nearest few. Any new per-bot transient light needs the same treatment. Fixture
lights are hand-placed and must stay **spatially spread** — clustering lanterns
wastes slots and flattens the darkness.

## The grass: a field stood around the eye

**What a field costs is what can be SEEN of it, and nothing about how much
ground it covers.** That one sentence is the whole design, and it is the
inversion of what the field used to be: every tuft on the map was one thin
instance, scattered at load and drawn every frame from one bounding box over
the valley, so a map paid for its grass by AREA and every layout carried a tuft
budget — 0.1 tufts a square metre on Cinderhaven, 0.4 on Harrowmead's pasture,
spread as thin as the ground was wide and read as weeds standing in dirt. Now
nothing about a blade is stored per blade, the blades are placed in the vertex
stage around the eye, and a layout states how lush a field is and never how
many blades that costs (`GrassRect.density` is a SHARE, 0..1, of the quality
rung's field — see `docs/world.md`).

### The mask, the patches and the one blade order

**`world/grassMask.ts` bakes the field once per map** into one RGBA8 texture's
worth of bytes, half a metre a texel until the extent would pass 2048: the
ground's height as a 16-bit number over two channels, density in the third,
and in the fourth the height multiplier with the WET bit on top. It is where
every refusal lives — a carriageway (sampled 2x2 per texel so its edge is a
coverage, not a staircase), a collider's footprint (rasterised box by box and
padded most of a texel, so the filtered edge lies outside the wall rather than
straddling it), a structure's DRAWN part standing in the grass
(`GameMap.partBoxes`, the same test with the pad capped at half the part's own
narrow side), the ground under a water rect's surface (a REED BED: thinner,
taller, no turf) — and it is pure, so every client bakes the same field.
**A reed bed grows in the SHALLOWS and nowhere else**: whole to
`reeds.fullDepth` of water and gone by `reeds.maxDepth`, because a reed stands
0.3..1.8 m and a bed laid at every depth put a scatter of tips in the middle of
open water — grass in a lake, on every map with a pool. So a rect says where
reeds MAY grow and the water's depth where they do. A rect that should stop at
the bank instead is `GrassRect.dry` (a meadow that happens to cross a pool),
and under water only the density of the rects that are NOT dry grows, so a
meadow over a reed fringe neither thickens it nor thins it.
**The parts are there because most of a building that meets the ground is not
solid**: a barn's plank floor, a plinth, a doorstep and a manger are visual
boxes, and asking only the colliders grew a meadow up through the barn's floor.
They are each part's own vertex bounds carried through its transform, taken in
`MapBuilder.recordParts` before the merge takes the parts away; a part built
from finished vertices (`Structure.freeform` — a batch of rubble, a contoured
road) is skipped, its bounds being a batch's rather than a shape's, and roads
are not asked at all because their footprint already feathers the verge.
**The shader reads it by hand**, four `textureLoad`s and a bilinear mix,
because the height is split over two bytes and filtering the bytes would blend
a carry into the wrong one; the wet bit is taken out of the alpha before
anything is averaged.

**The field is drawn as square PATCHES** (`CONFIG.grass.patch`, 8 m), anchored
on whole patches in WORLD space so a blade does not move when the mask's extent
does. Every patch holds the same SEEDS — a root in the unit square, a `rank`,
two random numbers — and the thin-instance matrix is the patch: X scale its
side, translation its corner. A patch's own position is hashed into every seed,
or the field repeats every eight metres.

**The blade order is the load-bearing part.** A patch mesh holds a PREFIX of
one order in which every prefix is spread evenly over the square — a jittered
grid read in bit-reversed quadtree order with each node's four children
SHUFFLED, because plain bit reversal puts the first 4^j blades in the same
corner of every block, a lattice a field shows at a glance as rows. So a far
patch drawn from the first eighth of the blades is the same field, thinner, and
**the shader's keep test is one threshold over rank**: a blade is drawn if
`rank < keep(d) * density`, and the last fifth under the threshold SHRINK into
the ground rather than blink out. `keep(d)` is 1 inside `near` and `(near/d)^2`
beyond — a constant number of blades per unit of SCREEN — floored at
`thinFloor`, and a thinned blade is WIDENED as `1/sqrt(keep)` and shortened a
little, which is what lets a hillside at a hundred metres read as a carpet
rather than a comb.

**`GrassSystem.keep` and the shader's `keepShare` must agree number for
number.** The CPU picks the mesh a patch is drawn from — the smallest one
still holding every blade the shader will keep there, meshes stepping by
`LOD_STEP` (√½, so a patch wastes at most 29% of its vertices on blades the
shader collapses) — and a patch drawn from a mesh holding fewer blades than the
shader keeps is a patch with a hole in it. Meshes at an eighth and below carry
a single TRIANGLE per blade instead of five; they are only ever chosen thirty
metres out and further, where a blade's curve is not a thing anybody can see.

**The sight scales every distance** (`lodScale`, the zoom against `fovHip`):
with a 6x scope up the far field is on screen at the size a near one was, so
it is drawn as one, and the field reaches further while the sight is up.

### The turf: why the field is a carpet and not a comb

**Past `near` the blades thin, and whatever is between them is the map's own
floor** — on Harrowmead, cracked earth. The TURF is a sheet laid on the same
ground from the same mask, in the colour the field reads as from the distance
it is drawn at: the dark floor of the stand under your feet, the field's own
average green on the far hillside. Three patch meshes (1, 2 and 4 m cells,
`TURF_LODS` in `wgsl/grass.ts`) out to the rung's `turf` reach, capped at the
map's `fogEnd`. **It is biased toward the eye by `ROAD_DEPTH_UNITS`, because it
IS a road's problem** — a sheet coplanar with the floor — and it stays under a
road by growing nowhere a road is. Under water it does not grow at all.

**How much of the floor it covers is a RAMP over density, never a cut.** It
covers half the floor at `turf.from` (0.5), none of it `feather` below and all
of it `feather` above, the density it reads nudged by a slow noise (`wobble`,
over `wobbleLength` metres) so one density is not one flat wash: a thin field
is blades standing on the map's own floor, which is what scrub and a meadow
gone to seed ARE. It was a cut once — the contour at half, wandered by a noise
at 0.8 m — and fields are AUTHORED near half as often as not (Kurenai's
paddocks at 0.55, Sarab's oasis at 0.45), so wherever the density sat inside
that noise the floor broke into dark islands with hard edges: the splotches in
`reference-media/grass-splotches*.png`. Read per PIXEL, so it holds still
however coarse the patch drawing it.

**A ramp is a BLEND, and the turf is the one blended draw that leaves the
frame's coverage alpha alone.** Under `ALPHA_COMBINE` it would add itself to
the coverage `CelInk` scales its edge by, and take the ink off every blade
standing in a lush field — so its colour blends `SRC_ALPHA / ONE_MINUS_SRC_ALPHA`
and its alpha `ZERO / ONE` (`TURF_BLEND`, `render/grassProgram.ts`; while it was
Babylon's, its material wrote those factors into the engine's alpha state on bind,
Babylon having no alpha mode for them). Two more things follow. It draws at
`"opaque"` (`BABYLON_EXIT.md` X4.6c), where group 0's **ALPHA-TEST list** had it until
then: a blend has to land after the floor it lies over, and **the floor and the roads
are at `"beforeAlphaTest"`**, ahead of it ("Our renderer's frame", below), with the
sky at `"afterSurfaces"` behind them. Nothing else is at `"opaque"`. And it writes **no depth**: the
floor has written the surface, the blades are drawn before it and test it out where
they stand, and a sheet that wrote depth wherever it was a hundredth covered would
hide every coplanar mark laid after it.

**The patches are STITCHED rather than skirted.** A fine patch beside a coarse
one samples the ground at different points, so their shared edge is two
polylines and the floor shows through between them. That crack was once closed
by a SKIRT hung down every edge — invisible while the turf was opaque, and a
grid of dark lines under a blend, because the skirt and the sheet beside it land
on the same pixels along every seam and a blend counts twice. Now each patch is
told, in two spare matrix entries, which `TURF_LODS` row each EDGE is drawn at
(the coarser of the two patches either side) and which lift each CORNER takes
(the coarsest of the four meeting there), and the vertex stage draws an edge
vertex on that row's polyline: the ground at the coarse cells, joined straight,
at the coarse lift. Both sides of a seam work it out from the same rows, so both
draw it through the same points. **`GrassSystem.turfRow` is therefore a pure
function of the patch and the eye, and never of what the walk happened to
draw** — a neighbour the frustum culled is still stitched to as the row it WOULD
be drawn at, or a seam half on screen opens. Painted solid magenta at full
cover, the three rungs meet with no floor showing at either ring.

### Where a field ends

**A rect is a rectangle and no field is**, so the bake thins the field toward
where it ends along a line that wanders (`edge` metres deep, on a wave
`edgeWave` long). **It is the UNION's edge and never a rect's**: two fields laid
edge to edge are one field, and a feather per rect would open a bare seam down
every join — Harrowmead's borderland is a hundred and fifty rects laid exactly
edge to edge. So each texel's distance to the nearest texel NO rect covers is
measured (a two-pass chamfer), and a carriageway or a wall is not in that test:
grass stops against those as sharply as it ever did. A tended lawn states
`edge: 0` and is cut clean.

### The wind in it

All of it is taken at the ROOT, so a blade bends as one stalk: the steady sway
(`CONFIG.wind.grass.travel`, the number the fern is set against), a quick
flutter, and the GUSTS — a slow noise field carried DOWNWIND along
`CONFIG.wind.dir`, which leans every blade it is over and turns its tip up to
the sky (`sheen`), the pale wave you watch roll across a hayfield. A blade
keeps its length: the further its tip travels, the lower it stands. Pushers
(the nearest bodies' FEET) part it and lay it over, gated on height so a man
on a roof does not flatten the lawn below him.

**A blade is lit on the side the light is on and seen from whichever side faces
the eye.** A leaf is thin enough that the key comes through it, so the key term
takes the blade's normal flipped toward the LIGHT and turned part way to the
sky, and the face turned away from the eye gets `transmit` of it; everything
else takes the normal turned most of the way up, so a stand is lit like the
ground it covers and does not scintillate facet by facet under a banded key.
Before this a field under Harrowmead's 14-degree sun stood in its own shade.

### The field, ours: one draw for each mesh it was

**Since `BABYLON_EXIT.md` X4.6c no blade and no turf is a Babylon mesh, in a round or
in the map editor's build while it stood, and the two `ShaderMaterial`s are gone**: `render/GrassDraw.ts`
draws a patch mesh as a RUN of one index buffer, instanced, a patch an instance, over
the program in `render/grassProgram.ts` and the bodies in `shaders/wgsl/grass.ts`.
`GrassSystem` keeps the walk, the frustum test, the levels of detail and every number
as it had them and writes plain arrays: a patch is two `vec4f`s rather than a matrix
(side, lift and corner; edges and corners), the runs' patches go up end to end in a
buffer of ours as the main pass begins, and five-triangle runs share one set of seeds
and one-triangle runs another, each a prefix of it, where every mesh held a copy.

- **The field states its own eye, lamps, fog and wind, as its materials did**, in a
  block of its own (`GRASS_BLOCK`), under the names the bodies and the shared chunks
  read, and those names on the FRAME's block are renamed for these programs alone
  (`FIELD_FRAME_BLOCK`, `frameBlockExcept`), the layout unmoved, so the frame's one bind group binds. It
  matters that `pointLocal` in `celShadow` reads the field's `pointPos`: the frame's
  are the same lamps only on a frame both were pushed. So what the field takes from the
  frame is the view-projection, every shadow, the clouds, the lightning and the lamps'
  cones. A later step may well collapse this; it costs a 1.5 KB block a frame and it is
  what kept the bytes.
- **In every pass, read and not assumed.** No shadow map, no lamps' atlas, no bake and
  no glow's mask, before or since (each patch mesh was `noShadowCaster` and `noGlow`,
  in no render target's list). It RECEIVES shadow, clouds and the flash from the frame.
  It is inked because blades write depth and alpha 0, the turf writing neither to the
  channel the ink reads. Its fog is its own `fieldAtmosphere` over the field's values,
  and its wind its own clock (`values.time`, which `update` advances, so a held world
  is a held field) over `CONFIG.wind`'s one bearing.
- **The size gate is the field's one sphere** (`Game.drawGrass`, `keepsSphere`), as
  `offer` asked it of each patch mesh, which all held it. No Babylon frustum test ever
  read them (`alwaysSelectAsActiveMesh`); the walk's own is the only one.
- **A rung change rebuilds the blades' seeds and nothing else** (`setQuality`), and a
  map's teardown takes the lot back (`GrassSystem.dispose`, `GrassDraw.uninstall`), the
  mask's texture and every buffer. A new round is that teardown and a new build, as
  ever (`installMap`; the map editor's tier-3 rebuild was too, until X5.3c).
- **Nothing in a frame allocates but the frame a patch buffer grows**, and that is
  safe where it happens: inside the render, ahead of this frame's draws, the last
  frame already submitted.

**The blades fall where the one run has them fall** (`render/NearestRun.ts`, "The one run"
below), one key, the field's centre, every run in `GrassSystem`'s order. They sort as a block
on what was Babylon's opaque list; under the 0.05 m near plane a 32-bit depth steps by
centimetres at range, and a blade standing in water crosses its surface. So an exact tie is
real and goes to the later draw, and which draws later depends on the eye: the field's centre
is nearer than the water from some eyes and farther from others, on one map.

| row | keys (field, water) | at `"beforeAlphaTest"` while the water was Babylon's | at `"first"` likewise |
| --- | --- | --- | --- |
| `greyfen-shore-ahead` | 85.5, 85.7 | 355 px by up to 60/255 | byte-equal |
| `harrowmead-shore-ahead` | 34.6, 76.3 | 251 px by up to 154/255 | byte-equal |
| `harrowmead-shore-behind` | 189.8, 165.9 | byte-equal | 58 px by up to 76/255 |

**That table is why the water and the blades could only be right together.** From X4.6c to
X4.6d the blades took one point or the other each frame, and a frame reaching reedy bodies on
both sides of the key moved pixels, an accepted, temporary picture difference (`BABYLON_EXIT.md`,
"Decisions", the owner's of 2026-11-04) that **ended at X4.6d** with the one run: `sarab-shore-flip`
and the seven poses of X4.6c's review are byte-equal to Babylon's order again. **The map editor's
build's blades and water were not held**: its whole world was on Babylon's opaque list, ahead of
the run, so neither could interleave with it by key, and a few of its frames differed (against
21839d1, Sarab's `wadi` 456 px by 91/255 at worst) until X5.3c deleted it. Greyfen's six eyes come back
byte-equal or inside their own residue, but **that is those eyes and not the map**: a difference
there was the blades against the WORLD, and behind it they tie the way they did only where every
tying surface sorts nearer than the field's centre, which is inferred and not measured
(`BABYLON_EXIT.md` X4.6d's note and its review's table). **The `backed` panes were on that list too (ours, ahead of the run, since X4.6e), and no blade can
reach one, nor can the water**: over all three maps with any, not one of 14,844 triangles is
within a blade's height and sway of a texel that grows grass, nor within half a metre of a
body's surface range.

### The rules that are not visible until they break

- **`follow` is pushed from `tick` in EVERY state**, beside the water's, and
  `update` (the clock, the lamps, the pushers) is the camera tail. A field
  chosen only in the tail is a deploy screen over bare ground — which is how
  the rule was found. It stands ahead of `WorldCulling.update`, where it had to
  while a patch mesh's `isVisible` was what the cull's `offer` read, as the water's
  had to for its grid/quad swap until X4.6d. **The gate that replaced it
  reads `keepsSphere`, so `drawGrass` and `drawWater` stand AFTER that update**, with
  the other draws of ours, for the eye they measure from.
- **A run with no patches this frame is not drawn.** The mesh it was had to be made
  INVISIBLE, Babylon drawing a thin-instanced mesh at a count of zero as one plain copy
  at its own origin; a draw of ours is simply skipped.
- **Growing a patches' buffer remakes group 2.** It starts with room for 2,048 patches
  across a kind's runs, and doubles (`GrassDraw.growPatches`): the old buffer is
  destroyed, and a group still naming it would have WebGPU refuse the submit WHOLE —
  the entire frame comes out black, not just the grass. It was `resetDrawCache` on a
  mesh until X4.6c. Forced in a live round by setting a kind's `capacity` to 1 and
  cutting a run's `patches` short (X4.6c's note): the field draws on, whole.

### What it costs

Measured on the Windows box at Harrowmead's pasture, four vantages, with the
grass hidden versus drawn in one session. At 1080p the frame is CPU-bound near
500 fps and the field is inside the noise; forced GPU-bound at 4800x2700 it
costs **0.6 ms on `low` and 0.9 ms on `high`** (the old sparse field cost 0.1–
0.15 ms there). **It is PIXELS, not vertices**: cutting the vertex work by a
third moved nothing, and the blades are about three quarters of it and the turf
the rest. A phone gets `low` on a fresh install (`defaultGrassQuality`, the
coarse-pointer test). The bake is 120–450 ms per map inside the loading card,
Harrowmead's borderland the largest; the mask is 16 MB of GPU memory at its
2048 cap.

**Not built:** the turf carries no bounce light (neither do the blades — the
field never did), and nothing tints the TERRAIN under a field, which would be
the cheaper far field but costs the bumped ground variant its sixteenth
sampled texture.

## The one run: the zones, the blades and the water

**They are one nearest-first order at ONE point** (`render/NearestRun.ts`, `BABYLON_EXIT.md`
X4.6d): first of everything of ours at `"beforeAlphaTest"`, behind what is left of Babylon's
opaque list. All three were on that list, every test is LEQUAL, and ties among them are real:
a blade growing through a stone, a blade standing in water, a stone at a shore. So each list is
sorted as Babylon sorted it (`Game.nearestPull`, inside the render: the sphere's centre off
`globalPosition`, squared, stable over the order the meshes were made in) and the three are
merged, an equal key going to the mesh made first: the water's, then the blades', then the
zones'. **Nothing is left on that list in a round** since X4.6e: the `backed` panes, the last of
it, are ours and drawn ahead of the run ("The back-to-front run"), and nothing in the run ties with
one: no zone triangle meets a pane's box, no blade can reach one and no water surface comes within
half a metre of one (X4.6b's and X4.6c's reviews, every map with glass; `sarab-pane-water`'s
drowned car is SEE-THROUGH glass, in the back-to-front run, and the water it shows is drawn first
either way). **Two points were never a design**: the near and far runs of
X4.6b and the blades' per-frame point of X4.6c existed only because the water was Babylon's and
could only be drawn around, and each is gone. A third list that sorts with these owes the merge
a line and its made-first place in the tie. **A NaN key sorts last**, read as +Infinity at the top
of the loop, because no comparison holds of one and an arm assuming the other two had failed would
spin; no shipped path to one is known.

## The back-to-front run: the glazing and the fades

**A round's GLAZING, its SPARKS, DUST DISCS, SCORCH and BLOB SHADOWS are OUR renderer's since
`BABYLON_EXIT.md` X4.6e, and no mesh is made of any** (`render/GlassDraw.ts`,
`render/FadeDraw.ts`, `render/FarthestRun.ts`). They are one step because the blended ones are
one ORDER: each writes no depth, so what lies over what is the sequence they are drawn in, and
Babylon's transparent list put a fade behind a pane and another in front of it by one sort.
**So there is one sort of ours over all of them**: `FarthestRun`, the frame's one draw at
`"beforeBlended"`, farthest first by Babylon's
own key, `_distanceToCamera`: the SQUARE ROOT of the bounding sphere's centre from
`globalPosition` (two different squares can share a root, so the key is the root), a tie going
to the mesh that stood first in the scene — the sparks, the discs, the scorch, then the panes,
then the blobs, which in a first round were made after the panes (`Game.farthestPull`). The
sparks' blooms go into the glow's mask in that same order
(`addGlowMaskBlended`), where the mask's own blended list drew them.

- **A pane is one draw of its group**, under its OWN world matrix: a group of one `PaneBlocks`
  takes as it stands is not at identity, and its positions are local to that matrix. The
  matrix is read WHOLE out of storage (`celVertex.ts`' placed stage), because the uniform it
  stands in for was a whole matrix to the compiler. It is offered as its mesh was — its block's
  cell (`WorldCulling.offersBlock`), the size gate on its record's sphere, the sphere's frustum
  test (`Game.glassPull`). Its material is its probe's recipe (`glassProbeRecipe`) and its cube
  is read where the bake left it, sampled as `wrapCubeTexture`'s view sampled it; no cube is
  wrapped for Babylon any more (the default cube's view, for the map editor's build, went at X5.3d).
- **The `backed` panes write depth and are not in the run**: they are drawn nearest first by
  the squared distance to their sphere's centre, AHEAD of everything else of ours at `"beforeAlphaTest"` — the one run, the
  palette, the blocks — where Babylon's opaque list drew them, which is the whole of what makes
  a backed pane pay. **Babylon's list is gone** (no scene, since X6.1h).
- **A break writes into our buffer** (`GlassDraw.collapse`, `GlassFx`): a block that holds a
  breakable pane keeps a CPU copy of its positions, and only it.
- **A fade is one draw of one instance of its kit** (`entities/fades.ts`): a spark, a disc, a
  scorch or a blob, each the mesh it was as plain data — its node composed as the mesh was, its
  `visibility` multiplied into its alpha LAST — drawn by one program that is each unlit
  `StandardMaterial`'s pixel read off its compiled effect (`shaders/wgsl/fade.ts`): the slot's
  colour, the opacity map's alpha (the scorch's and the blob's, Babylon textures read through
  the seam), `EmissiveFog`'s fade where the material wore it (not the blob). The pipeline state
  is each material's: blended `ALPHA_COMBINE`, no depth written, back faces culled, but for the
  scorch (no cull, `-4` and a slope of `-2`). A spark and a disc pass the size gate as emissive
  meshes did, never dropped; a scorch and a blob are gated on THIS frame's sphere, the pools'
  rule (no drop can latch). **Babylon's gate LATCHED them, and that is dropped on purpose** (the
  owner's decision of 2026-11-06, X4.6e's review, after a commit that ported it exactly): it read
  the bounds as of the last time the mesh's world was COMPUTED, which `_evaluateActiveMeshes` did
  only for a candidate the gate kept — one never computed at the world origin under its built
  radius (a scorch's 1.41 m, a blob's 0.85 m) — so either was dropped from the moment the eye
  stood farther than `2 r perRad / 3` from where it was last computed (381 m and 229 m at a
  384-pixel-high viewport, 1,072 m and 643 m at 1080p, from the origin) and was not drawn again
  until the eye came back within reach. **X4.6e called it "the last frame's sphere, which no bank
  row can tell apart"**: no row can, because the harness's `scene.isReady()` computed every mesh's
  world, and a live probe found it.
- **No pose for the warm-up**: every pipeline of these is on the round's declared list
  (`Game.roundPipelines`), which the building card waits on, and nothing is posed.
- **The map editor's build's glazing was Babylon's**, one mesh per placement per material over
  the default cube, on Babylon's lists with the editor's own `ed-*` proxies, until X5.3c deleted
  that build (and X5.3d the default cube's wrapped view it sampled).

## The water: a mirror with a body under it

**It is OUR renderer's since `BABYLON_EXIT.md` X4.6d (in a round, and in the map editor's build
until X5.3c deleted it), and no mesh is made of it** (`render/WaterDraw.ts`,
`render/waterProgram.ts`, the bodies in `shaders/wgsl/water.ts`). A body is one draw, of its grid or its far quad, two ranges of one index
buffer over one storage array. What it keeps, and what proved each:

- **Its order is the one run's**, above: it was on the opaque list, nearest first by the rect's
  centre, depth write on, LEQUAL, bias 0, back cull, no blend, and it still is, in that place.
- **In every pass, MEASURED at the BEFORE and not assumed**: over 90 frames of a real round and a
  re-bake on Cinderhaven (720 draws) and Hollowmere (90), every draw of a water mesh was in the frame's
  main pass, none in a shadow map, the lamps' atlas, a bake or the glow's mask. So it casts nothing,
  bakes into nothing and blooms nothing, then and now. It writes depth and alpha 0, so the ink draws
  on it as it did.
- **It states its own eye, key, lamps and fog**, as its material did (`WATER_SHARED`, one block over
  every body; `WATER_BODY`, one a body and written once). `frameBlockExcept` renames those names on
  the frame's block for this program alone, the layout unmoved, as the grass does, and `pointLocal` in
  `celShadow` reads the water's `pointPos`. What it takes from the frame is the view-projection, the
  six shadow maps' fields, the clouds, the lightning and the lamps' cones. The key is copied in
  `commit`, the rotors' array too, as a material read both live at its bind; a held world is held
  water because only `update` moves the clock and the lamps.
- **Its group 0 is its OWN**: the frame's block and only the six shadow maps at the head of
  `FRAME_TEXTURES`, a prefix so each keeps its binding. The frame's whole group and these three
  would be 17 sampled textures in the stage, over WebGPU's promised 16, and a material never
  declared the foliage or the irradiance. The group is `WaterDraw`'s, over the frame's handles.
- **Three textures, three owners.** The BED-DEPTH map is ours, `r8unorm`, one a body, one a build. The
  FOAM mask is ours since `BABYLON_EXIT.md` X5.4d (`TextureMaker.image`): decoded as Babylon's `Texture`
  decoded it (the file's bytes in an untyped `Blob`, `createImageBitmap` unpremultiplied and unconverted),
  uploaded flipped, its nine levels Babylon's filter, its sampler Babylon's (repeat, linear, anisotropy
  4); until it decodes it binds what Babylon bound for a texture not ready (the engine's empty texel,
  `NEAREST`, wrapped as the foam is), and it is the page's PENDING DATA meanwhile
  (`core/PendingData.ts`, `Game.pending`; the scene's, as the `Texture` was, until X6.1h),
  so the page's readiness waits for it as `scene.isReady()` did. The MIRROR
  is the bake's cube, read where it lies through a view over all six faces and every level; the
  water's pool makes no wrapped view (and `wrapCubeTexture` itself went at X5.3d with its last
  reader, the map editor's build's glazing). **Both samplers of ours are stated as Babylon's bind built them, measured at the BEFORE**: the
  bed linear, clamped, `mipmapFilter` linear and `maxAnisotropy` 4 for its one level, because Babylon
  turns the anisotropy on for `BILINEAR`; the cube linear in all three, `repeat` as `INVCUBIC_MODE`
  gives it, `maxAnisotropy` 4.
- **The map editor's build's water was the same water**: the same draw, the default cube at strength
  0, so the analytic half of the mirror, and a rect's tier-3 rebuild remade every body. Its PLACE
  differed: the whole world was on Babylon's opaque list there, ahead of the run (`BABYLON_EXIT.md`
  X4.6d's note has the numbers), until X5.3c deleted that build.
- **The size gate is each body's sphere** (`Game.drawWater`, `keepsSphere`), the frustum the same sphere
  alone (`inPlanes`, in the pull), the rect's box with the tallest crest over it, as both its meshes
  held it.

**Everything about how water is drawn follows from one sentence — it is a
mirror with a dark body under it, and which of the two you see is the angle you
are standing at.** Getting that wrong is what made every earlier version of
this shader read as painted plastic, and the failure is instructive
because the code looked reasonable: the body colour was a Fresnel between a
"deep" and a "shallow" palette entry, with the shallow one described as the sky
sheen. A Fresnel saturates within a few degrees of the horizontal and a pond
seen from its own bank is never anything else, so the whole surface returned one
flat colour from every vantage a player has. The fix was not a better tint. The
grazing end of the Fresnel has to return a PICTURE.

The composite, in order: the **body** (deep graded toward shallow over a shoal
and then toward the map's own `floorColor` in the last few centimetres, off the
baked bed-depth map, lit by the same banded key, ambient and sky fill as the
ground it sits in); the **mirror** (the map's own sky colours with the light's
glare in it, and a picture of the world composited over that out of a cube
probe); **Schlick** between them; the **light on the waves**, cut hard; the
**foam**; the **atmosphere**, copied from the cel shader but for one ramp.

**And it MOVES — the swell is geometry, and that is what stopped it reading as
flat.** A plane with a normal painted on it can honestly carry about a quarter
of a metre of implied relief before the slope aims the mirrored ray at the ground
behind the player, so the old surface was a flat sheet with a fine crinkle over
it at every range, and that is exactly what it read as — photographic foil in a
drawn frame on a pond, a grey sheet on a sea. Now the grid under the eye is
displaced by the same wave field the fragment lights, so a crest occludes the
trough behind it, the waterline runs up the bank and drains, and **the ink finds
the crests of a sea by the depth step they leave, exactly as it finds a
roofline** — which is the most hand-drawn thing on the water and costs no term
of its own.

### The grid: one mesh, stood under the eye, cut by clamping

**Every body draws the SAME grid**, built per `build` in `WaterSystem` and
stood under the camera by a uniform (`gridOrigin`) rather than by moving
anything, and **each rect is cut out of it in the vertex shader by CLAMPING** each
vertex into the rect. The grid and the rect are both axis-aligned, so a clamped
cell is exactly the cell's overlap with the rect: wholly outside collapses to a
line and draws nothing, straddling the shore is trimmed to the edge. No
fragment is discarded, and a pond and a sea partitioned into eight rects are the
same geometry. Three things follow and all three are load-bearing:

- **The grid and the quad stand at the origin with each body's bounds stated BY
  HAND** (`WaterDraw.addBody`), the rect and the tallest crest the field can raise.
  Their vertex positions are not where they are drawn — `position.xz` is an offset
  from the grid's origin and `position.y` is not a height at all but the CELL SIZE at
  that vertex, which the vertex stage's sampling test reads. Nothing may read
  those vertices as world geometry.
- **The grid is uniform under the camera and geometric beyond**
  (`CONFIG.water.grid`), and the origin snaps to one near cell, so a near
  vertex lands on the same world point every frame and cannot swim. A far
  vertex moves a near cell's width at a snap, which is nothing against the only
  trains it carries: **a vertex draws a train only where it has `grid.detail`
  cells per wavelength**, so the swell leaves the geometry of its own accord as
  the cells grow. That number is not a look. At 2.5–4 cells a wave the
  linear interpolation folds visibly along the triangle edges and the ink draws
  the GRID; at 5–8 it does not. Measured over a 30-frame walk across three
  snaps, the snap frames' difference was indistinguishable from their
  neighbours'.
- **The near `cell` decides which maps have a waterline that MOVES**, because
  the waterline is where the displaced grid meets the ground and a train
  reaches the grid only at `grid.detail` cells per wavelength. At 0.5 m
  nothing shorter than 2.5 m was geometry, which is the whole of a pond's
  spectrum — the default 12 cm swell is a 2.7 m wave — so Hollowmere's bog,
  Sarab's pools and Kurenai's stream lit their waves and stood dead at the
  edge while Cinderhaven's sea surged metres up its beaches. At 0.25 m a
  pond's top two or three trains are geometry near the eye, which is where a
  shoreline is read, and it measured under 0.1 ms of GPU on every vantage.
  **A map that states a smaller `swell` owes this check again**: its longest
  train is `swell / waves.steepness`, and it needs `grid.detail[0]` cells.
- **A body past `grid.quadBeyond` is drawn as a two-triangle quad instead**,
  swapped per frame in `WaterSystem.follow`, because none of the grid carries
  anything out there and its triangles would all be clamped to nothing at the
  cost of shading their corners. And `follow` is pushed from `tick` in every
  state (`docs/game.md`), because a deploy screen over the bay is a live view
  of a grid that would otherwise stand wherever the player last did.

### The wave field is analytic, and that is a rule

**Water is a MIRROR with a dark body under it, and it is SAMPLED FROM NOTHING** —
directional wave trains and no normal map, re-adding which brings back four
rules that existed only to hide its lattice.

**There is no normal map and there must not be one again.** The surface was
three scrolled, rotated, mutually-warped layers of a tiling fBm normal map, and
every one of those adjectives was a defence against the same thing: a lattice
sampled on a plane the size of a valley is a lattice you can see. It looked like
lichen anyway — cloudy directionless mottling, which is what fBm is and is not
what water is.

A sum of directional wave TRAINS has no lattice. **The vertex and fragment
stages evaluate ONE WGSL function** (`WAVES`, interpolated into both), the one
displacing by the height and the other lighting by the slope, so the shape and
the light can never describe two different seas. The trains are built in
TypeScript (`waveTrains`), **seeded and never random, and the seed is not the
body's**: a partitioned sea whose rects summed different fields would draw every
seam as a line across the bay. Three details in the field are load-bearing and
each is argued in the file: `exp(sin(x) - 1)` rather than `sin(x)` (crests are
narrow and troughs are flat, and its derivative is itself times `cos`); each
train sampled where the ones above it have DRAGGED the point toward their crests
(sinusoids at fixed bearings still beat on a period you can see, and the drag is
also what bunches the chop onto the swell's crests); and **deep-water dispersion
outright**, `omega = sqrt(g k)`, so the ripples crawl while the swell rolls —
give every train one speed and the field slides across the pond as a sheet, the
most obvious scrolling-texture tell there is. Bearings are drawn inside a SPREAD
that widens as the trains shorten: a wind sea's swell is ordered and its chop
comes from everywhere, and trains spread evenly all round are a crosshatch,
which read as crinkled foil.

**The spectrum is the MAP's and the steepness is the physics.** A map states one
number, `WaterEnvSpec.swell` — how tall its open water stands — and the longest
train's wavelength is that over `waves.steepness`, the chop walking down from
there to `waves.ripple`. So a pond is all ripple and a sea rolls, and one value
serves a map with a harbour and a millpond on it, because two caps apply per
body without anybody stating them: **no wave taller than the water under it**
(`waves.break`, so a flood meadow ankle-deep for twenty metres is calm and its
channel moves), and **no swell wider than the rect can raise** (`waves.fetch`, so
a six-metre creek on a sea map still ripples). A rect whose `sound` is
`"stream"` carries its whole field downstream along its long side — the rect's
own claim that the water runs, which is the half of the distinction geometry
cannot make.

**Two sampling tests, one per stage.** The vertex's is in cells (above). The
fragment's is `waves.detail`, in pixels per wavelength off `fwidth(vPosW.xz)`,
so it holds at any resolution and field of view. **What a pixel cannot draw is
not thrown away: its slope becomes ROUGHNESS** (`Waves.lost`), which blurs the
mirror, widens the light's cones and dims them by the same factor. So the far
reach of a lake goes to a soft sheen rather than flattening into a mirror that
shows the sun as a hard egg — and the trains are sorted longest-first, so the
first one a pixel cannot carry starts a tail it cannot carry either, which the
fragment counts as roughness for the cost of a multiply rather than a sin, a cos
and an exp each. That skip is what held the sea's GPU cost within 0.2 ms of the
flat plane it replaced.

### The mirror, and the three ways it can be got wrong

**A cube probe per water body, no parallax, explicit LOD.** All three halves of
that were measured into place on Harrowmead, and each of the other choices
produces a flat wash that looks exactly like a broken sampler:

- **The LOD has to be explicit.** A cube direction's screen-space derivative
  across a grazing water pixel is enormous, so the hardware's automatic choice
  is the bottom of the mip chain and every sample comes back as the cube's
  average colour — one flat colour, on every map, at every angle. It is driven
  from the wave field's own `resolved` fraction instead, which says the physical
  thing: ripples too fine to draw are roughness, and roughness blurs a
  reflection.
- **There is no parallax correction, and that is the opposite of the glazing.**
  A pane is vertical and a player walks ALONG it, so the correction is the whole
  feature there. Water is horizontal and its probe stands ON it, so the
  reflected ray leaves at a few degrees and what it can reach is the far
  surround — the ridge, the wood, the roofline — which is far enough that an
  infinite-distance cube is very nearly right. Correcting THAT against a box the
  size of the map is actively wrong: a ray at eight degrees crosses two hundred
  metres before it clears the roofline, so every pixel is re-aimed at the same
  far exit point and the reflection collapses to one colour.
- **The sky half cannot be a two-colour lerp.** The glazing gets away with
  `mix(fogColor, zenith, ...)` because a pane is a few square metres and its
  Fresnel is weak. A pond is a third of the screen and its Fresnel is 1 at every
  angle a player looks at it from, so whatever that function returns IS the
  water — and a sunset sky is not a gradient between two colours, it is a warm
  band about twelve degrees up with a cooler zenith over it. `domeAt` lays the
  map's own zenith, horizon and haze that way, which is why `WaterEnvSpec`
  needs no sky colours of its own.

`ReflectionSystem.bakeWater` holds a **separate probe pool** from the glazing's,
because the two are baked at different moments of one `installMap`: the
water's sites are known only after `WaterSystem` has baked its beds (its
cubes are keyed apart in `ProbeBake`'s pool). A body is handed its
cube once, at the build — a bake that cannot draw fails the world (X3.7b), and
the `rebind` that pointed a body at Babylon's cube went with Babylon's bake at
X3.7c. The site is not the rect's centre — a
rect is its extent and not its shore, and Greyfen's flood is one 250 m rect of
which 11% is wet — so `WaterSystem.bakeDepth` hands over the depth-weighted
centroid of the WET cells it found on its way past. A round whose world
failed bakes nothing (as the map editor's build did, until X5.3c) and returns
strength 0 on the default cube, exactly as the glazing does, which leaves the
water showing the analytic sky and no more.

### The light on the waves: cut hard, in degrees, and asked of the waves

**The PICTURE follows the swell and only part of the chop (`mirrorChop`); the
LIGHT follows all of it.** That split is the stylisation, and it is how water is
painted: the far bank's reflection is a few smooth, wobbling shapes, and the sun
on the same water is a scatter of hard sparks. Asked of one normal, the chop
steep enough to break the sun into glitter breaks the reflection into foil with
it — which is what every photographic water shader does and exactly what did not
belong in this frame. The Fresnel is taken off the picture's normal, so the mix
between body and mirror is as smooth as the mirror.

**Every light on the water is a cone on the MIRRORED RAY, cut hard in
degrees** (`CONFIG.water.light`): within `glint` of the light a facet shows the
light itself, within `sheen` the path of light round it, and a point light gets
the same pair (`lamp`) so a lantern lays a broken column across a creek. Where
they are is where the wave field puts a facet, and they move because the waves
do — **no lattice, no clock, and no sparkle that moves on its own**, all three of
which have been tried on this surface and rejected on sight. The unresolved
chop widens both cones and spends the same light over the wider one, which is
what keeps a calm far reach from drawing the light's image as a hard egg. This
is also what finally fires under a LOW sun: the Blinn lobe it replaced wanted a
facet within a few degrees of the half-vector against centimetres of relief, and
at Harrowmead's 14.5 degrees it multiplied out to nothing (it was `FINDINGS.md`
14 for that). `WaterEnvSpec.glint` scales both cones' strength.

**Light THROUGH a backlit crest** (`light.through`) is the one diffuse term that
is the water's own: looking toward a low light, the thin top of a swell lit from
behind glows in the water's shallow colour. It needs the light ahead, a face
turned toward the eye and the top of a crest, it arrives through the body so it
is what the Fresnel leaves, and it is two hard steps rather than a gradient. **It
is scaled by the map's SWELL** (`through.swell`): a pond's ripple has no crest
thick enough to see into, and on one the term drew flat pale coins.

**The body's key light is BANDED on the swell's normal and never on the chop's**
(`waterBand`, over a `scatter` floor), so its tone patches are the shapes of the
waves. The floor is physics before it is taste — what colours water is light
scattered inside it, which does not care which way the surface tilts — and
without it a wave's back facing away from a low sun went to ambient and read as
a hole in the sea.

### The body, the bed and the foam

**The depth fade is Beer-Lambert and not a ramp**, and the difference is not
subtle on a lumpy bed: a linear fade that clamps draws the depth map's own
contour line across the water wherever the bed crosses it, and a flood meadow is
nothing but scattered pockets a few centimetres either side of one. An
exponential is what absorption is, has no knee anywhere, and never quite reaches
the deep colour — which is also true of water. The depth it reads is the
DISPLACED surface's, so a trough over a bank is shallower than a crest and shows
more of the bed.

**The bed shows THROUGH without the water ceasing to be opaque.** There is
exactly one see-through material in this renderer and it is glazing; what the
last few centimetres do instead is grade the body toward the map's own
`floorColor`, which costs no blend, no sort and no second draw, and at five
centimetres of water over a bank is indistinguishable from the thing it stands
in for.

**Foam is a LINE along the waterline, measured as a DISTANCE rather than a
depth.** The shader divides the water's depth by the bed's own slope (two more
taps of the bed map) to get how far the waterline is, so the lace is one width,
`foamWidth`, on a steep bank and a gentle one alike. Keyed on depth alone it was
a line on the steep bank and a SHEET on the gentle one — a flat just awash is
shallow over its whole area — and `foamSlope` is the floor under the slope so a
truly level shoal foams only where it meets the air.

**The bed map is SIGNED, and the foam is only where the waterline is because
it is.** The byte spans `-depthDry..depthMax`, the bank above the surface
stored as negative depth. Clamped to zero instead, the filtered zero sat half
a texel UP the bank — under the ground — so the visible waterline read a few
centimetres deep, the lace measured from zero was drawn where the bank hid it,
and the slope two taps across the shore came out at half. On a sea's gentle
foreshore the error was small against the surge and the halved slope widened
the band into what looked right; on a pond's bank it was the whole band, and
Hollowmere and Sarab had no foam at all. The same reach up the bank is what
lets a crest RUN onto it: a grid vertex is capped by the depth it reads
(`waveCap`), and that cap reaches zero `waves.lap` up the bank — a clamped map
read every vertex on the bank as standing in water. So `lap` is how far up the
bank the edge can rise, and `depthDry` has to cover it with room to spare. **It is crisp and it is a
LACE**: hard edges, broken by the drifting mask even at the waterline itself,
thinning to scraps outward; a band that fills whenever it is full is a metre of
white paint along a gentle shore. Whitecaps are the same: on a swell tall
enough to break (`caps.swell`), at its crests, and only where their own mask is
thick — gated on the crest alone, the top of the nearest big wave went white
from end to end and read as a sandbar.

### The one thing that disturbs it: a rotor

**A downwash is a HOLE and not a wave, and that is the whole shape of the
term.** Concentric rings spreading from a point is what a RAINDROP does; what a
rotor puts on water is a dark matted disc with a white rim, and the rings are
only the wake running out from under it. So the disc is drawn first, the rings
start at its RIM — there is nothing left under the disc for a ring to be a ring
on — and the disc reuses three things the surface already has rather than adding
a fourth kind of shading. The ordered swell is pressed out of it
(`washFlatten`), because trains rolling on through a patch that is visibly being
shredded is what tells a viewer the two effects are drawn by different things —
and pressed out of the GEOMETRY as well as the light, the vertex stage reading
the same sites (`washCore`), or the lit surface lies flat on a mesh still heaving
under it.
The mirror is roughened (`washBlur`), which is the term that actually reads as a
hole: a water surface is mostly its reflection, so the fastest way to say "this
is not a mirror any more" is to blur what it returns — and it goes into the wave
field's own `1 - resolved` rather than into a blur of its own, because the two
are the same claim, that **relief this pass cannot draw is roughness**, whether
it went missing to a pixel or to a rotor. And it foams (`washFoam`), into the
shoreline foam's own mix so the drifting mask breaks it up: laid on flat it is a
white circle painted on the bay, and the froth is an ANNULUS anyway, since a
downwash pushes the surface OUT and the middle stays the dark flattened hole.

**The sites are a uniform ARRAY and every body's material is handed the same
one**, which is what makes a wash sitting on the seam between two rects draw as
one hole in one sea rather than stopping dead at the partition — the pinwheel
partition rule above, paid back. `RotorWash` fills it (x, z, the ring's radius —
the DISC's, so the rim of the hole and the ring of spray are one
circle — and 0..1), `Game` pushes it through `WaterSystem.setWash`, and on every
map and every frame with no machine low over the water the count is zero and the
loop does not run.

**The rings take the wave trains' own sampling test and the disc does not.**
`washLength` is metres and a machine can be watched across a bay, so at range
the rings are finer than the pixel they are drawn in and are not detail but
aliasing; the disc is smooth and a smooth thing has nothing to alias.

**What decides whether the rings READ is the slope — amplitude over wavelength,
not either one — and it must be judged on a BRIGHT map.** Fitted first on the
night map at 0.09 m over 2.2 m, four times the steepest thing the wind's own
field produces, and on Sarab in daylight that rendered as a set of hard white
arcs: the crests were tipped far enough to catch the crest glint through its own
`smoothstep`, so what a viewer read was a stencil of rings rather than water
moving. A night harbour cannot fail that test, because a dark mirror returns
almost nothing at any slope. At 0.085 over 3.4 m the rings are legible on
Sarab's birkat and faint on Cinderhaven's bay, which is what a dark mirror
honestly does.

### Traps that cost time

**A trailing `//` comment in a GLSL string may not contain a semicolon.**
Babylon's shader processor splits statements at every `;` and moves the
remainder to its own line, so the tail of the comment lands as code. The error
names a word from the middle of your prose and a line number that does not
match the file, which is as unhelpful as it sounds.

**It does NOT bite on the WGSL path, and that was checked rather than
assumed.** The WGSL processor's `preProcessShaderCode` runs `RemoveComments`
over the whole source before the cursor ever sees a line, so a comment is gone
by the time anything splits on a `;`. **That is the TOP-LEVEL source only**:
includes are pasted in after the strip, comments and all, which is why
`wgsl/includes.ts` stripped every entry itself while Babylon read the bodies
(until X6.1c; the WGSL section below). Our preprocessor strips first
(`render/wgsl/preprocess.ts`), so comment WGSL freely. **There is no GLSL
string left in the tree for the rule above to be true of** — the trap is kept
because it is a fact about Babylon's GLSL processor that would come back with
any GLSL that came back, and because the WGSL section below states the one that
DOES bite a comment here, which is JavaScript's rather than the processor's.

**Water needs the sky fill the ground already gets.** `skyLightColor` by `n.y`
is what makes the cel shader's floors and roofs read as lit; water is the most
up-facing surface on any map, and leaving it out is what made a pond read as a
hole in a lit field.

**Three ghosts, all found by photographing a SMOOTH surface, and all three are
rules for anything else that goes smooth.** The water is the one surface in the
frame with no texture to hide a soft edge in, so terms that are invisible on the
ground drew shapes on it, each of which read as a separate object rather than as
light:

- **The mist's range ramp is smoothstepped here where the cel shader clamps
  it.** A clamped ramp has a kink where it starts, six metres from the eye; on a
  textured bank nothing shows it, and on the water it drew a ring round the
  player's feet on every map.
- **The shared `band()` has a FLOOR on its edge width (0.15 of a band), and on
  water that floor is the whole picture.** It is nothing on a facet, whose band
  index barely moves across a wall; the swell turns its normal a few degrees
  over metres, so 0.15 of a band is a ramp the size of a wave, and the tone
  patches arrived as soft translucent lobes. `waterBand` is the same function
  with a pixel-wide edge.
- **The caustics are the one SOFT term, because cut hard they drew a flat pale
  lobe under every crest of a shallow pond.** A caustic is a network finer than
  anything this field resolves; a brightening that rides the crest is what is
  left of it that can be drawn honestly.

## Hand-written WGSL: what the dialect and the processor decide

**Since `BABYLON_EXIT.md` X6.1c nothing of Babylon's declares the cel program**:
`CelShader.ts`' two stages (`celVertexShader`, `celFragmentShader`) and
`wgsl/includes.ts`' registrations went with the Babylon materials, so a shared
body has ONE reader, our renderer, and the meaning of every name it reads is
written beside our declaration of it (`render/frame.ts`,
`render/celMaterial.ts`, `render/celVertex.ts`, `render/celFragment.ts`).
What follows about Babylon's dialect, its stores, its include stripping and its
declaration lists is the history of WHY a body declares nothing — and the
dialect is still the one the bodies are written against (`uniforms.<name>`,
`fragmentInputs.<name>`), which our assembler honours.

**Babylon's WGSL is preprocessed and is not raw WGSL**, which is what makes a
shader in this tree readable at all: declarations are `varying vUV: vec2f;`,
`attribute position: vec3f;` and `uniform time: f32;`, and the bodies reach
them as `fragmentInputs.vUV`, `vertexInputs.position` and `uniforms.time`.
A fragment is `@fragment fn main(input: FragmentInputs) -> FragmentOutputs`
and writes `fragmentOutputs.color`. `#include<>`, `#ifdef` and `#define` all
survive the trip.

**Nothing is handed WGSL unless it is ASKED for**, and the two halves of asking
are in different places. A shader is registered into
`ShaderStore.ShadersStoreWGSL` rather than `Effect.ShadersStore`, and its
consumer states `shaderLanguage: ShaderLanguage.WGSL` — a `PostProcess` and a
`ShaderMaterial` both default to GLSL and will otherwise look the shader up in
a store nothing wrote (no `PostProcess` is left in the tree since
`BABYLON_EXIT.md` X5.2d: every pass of the post chain is ours, its program the
processor's output as compiled, and the rule is a `ShaderMaterial`'s). There used to be one thing in the engine that did the
opposite — `OutlineRenderer` picks WGSL for itself under WebGPU with no flag to
say otherwise, its constructor setting GLSL and then overwriting it, with no
`ForceGLSL` between as `StandardMaterial` has — and the patch that had to know
that (`OutlineFog`) is gone with the outline pass. Nothing in the tree drives
`OutlineRenderer` any more. The rule the trap taught still stands for every pass
here: name the store explicitly, because writing the wrong one is not a compile
error but a patch that silently does nothing.

**What several shaders share is an INCLUDE and not an interpolated
string**, and the reason is specific to WGSL rather than tidiness.
`src/shaders/wgsl/chunks.ts`' `WGSL_CHUNKS` (`celBand`, `celCloud`,
`celShadow`, `celGi`, `celProbe`, `celProbeBox`, `celDither`, `celSurface`,
`celVertex`) is the table our preprocessor resolves `#include<celShadow>`
against (`render/wgsl/preprocess.ts`); until X6.1c `wgsl/includes.ts` also
wrote every chunk into Babylon's `ShaderStore.IncludesShadersStoreWGSL`. The bodies are `wgsl/chunks.ts`'s and
`wgsl/celSurface.ts`'s (`celDither` reaches for `Dither.ts`'s, because there
the argument is sixty lines against a six-line function and a reader arriving
at either wants the other). The GLSL they replace were
template literals pasted into three shaders, which was survivable because a copy
that had drifted was a COMPILE ERROR in one of them: the uniform declarations
and the code reading them travelled together and a mismatch did not link. Two of
these includes declare uniforms and samplers, and under WebGPU those feed the
auto-generated `LeftOver` UBO struct — so three copies that disagree are no
longer a diagnostic anywhere. They are a **different UBO layout per shader**,
which fails as plausible values read from the wrong offsets, on one surface,
with nothing in the console.

**A shared BODY declares nothing, because it has two readers and only one of
them speaks Babylon's dialect** (`BABYLON_EXIT.md` X3.1). Our own renderer
(`src/render/`) includes the same chunks by the same names, and it needs plain
WGSL with explicit bind groups. So a chunk is a body with no `uniform`, no
`varying` and no texture or sampler line. It reads a uniform as
`uniforms.<name>`, an input as `fragmentInputs.<name>` (a vertex body:
`vertexInputs.<name>`, writing `vertexOutputs.<name>`) and a texture by its
own name, and its only directives are `#include<cel…>` and the `#ifdef` family.
**Both of the cel material's stages are bodies now**: the fragment is
`celSurface()` (`wgsl/celSurface.ts`) and the vertex stage — the world
transform, the wind's ramp and both rigged layers, the varyings — is
`celVertex()` (`wgsl/celVertex.ts`, `BABYLON_EXIT.md` X3.3a). Each side
declares for itself:

- **Babylon's declarations** were text in its dialect (until X6.1c). Each
  chunk's were in `includes.ts`'s `DECLARATIONS`, and every registered entry
  was those declarations followed by the body, verbatim. The cel material's
  own were `CelShader.ts`'s `celFragmentShader`, which ended in
  `#include<celSurface>` and a `main` that wrote `celSurface()`, and its
  `celVertexShader`, whose `main` was one call of `celVertex()`.
- **Ours are DATA** (`render/celFragment.ts`, `render/celVertex.ts`, the
  blocks they bind in `render/frame.ts` and `render/celMaterial.ts`).
  `render/wgsl/assemble.ts` turns them into a module. It emits the structs and every `@group`/`@binding`, runs
  the body through `render/wgsl/preprocess.ts` (which refuses any directive it
  does not implement), and makes two rewrites. Each `uniforms.<name>` goes to
  the block that declares it (`frame` or `material`), and an assembly that
  finds a name nobody declared fails there. A strided scalar array's element
  is read through `.el`, Babylon's own layout for one.

**The y flip is the PASS's, never a body's.** Babylon drew a pass that
rendered to a TEXTURE upside down, and its shader processor wrote that into
every module rather than into the source: the vertex stage's clip y times
`yFactor_` (-1 into a texture, 1 onto the canvas), and in the fragment every
`dpdy`, and the position's y (as `textureOutputHeight_ - y`) where the
fragment reads `fragmentInputs.position`, turned around ONTO THE CANVAS,
where `yFactor_` is 1. So a fragment built for a texture pass needs nothing.
**The dither and the facet normal are the two readers that would otherwise
mirror.** `assemble.ts` writes the rule for the kind of pass a module is
built for (`StageTarget`). The frame's main pass is a texture, so ours
negates clip y and leaves the fragment alone, exactly as Babylon's modules
did there. **A fragment for the CANVAS is refused** until a frame field
carries the render height, which Babylon's engine rewrote into its internals on
every resize; nothing of ours draws onto the canvas before X5. X3.1 recorded
this owed the other way round; it was the processor's code that settled it.

**Babylon never stripped an include's comments, so `includes.ts` did** (until
X6.1c deleted it with the registrations). Its
processor removes comments from the top-level source and THEN pastes includes
in whole. An included comment that quoted a texture or uniform declaration
would therefore be matched by Babylon's declaration regexes, and would mint a
binding with nothing behind it, losing every draw that uses it. So every
registered entry went through `stripComments` (`render/wgsl/preprocess.ts`,
the same function our side runs first), and a body's prose could say anything
on either side — as it still can on ours. The review of the split found this: the cel fragment's ~700
lines of comments had been top-level, and stripped, until they became an
include.

**Two declaration lists were the price, and they were the cheap copy** (one
since X6.1c). A name
one side forgot is LOUD: a WGSL error on Babylon's side, an assembly error or
a driver error on ours. `plans/webgpu-ref/shaders.mjs` builds our module for
every shape each map's factory compiled, into a real pipeline against an
EXPLICIT layout made from the bindings the assembly reports, so the per-stage
limits are counted against what is bound. **The bumped ground is at 16 of 16
sampled textures and 16 of 16 samplers on our side too.** A body that drifted
between two copies would have been silent, which is why there is one. When
the split landed it was proven by dumping every module Babylon compiled on
every map, before and after. Up to comments and order, the only change was
the cel fragment's `main` becoming a call to `celSurface()`.

**What X3.1 recorded as owed here was owed the other way round** ("The y
flip is the PASS's", above): it read Babylon's flip of `fragmentInputs.position`
(`internals.yFactor_`) as applied for a pass that draws into a texture, so that
the dither, keyed on that position, would owe the same flip in a texture
pass's `main` and the first cel draw (X3.3) would owe it. The processor turned
the position around onto the CANVAS alone, so a fragment for a texture pass —
the frame's MAIN pass among them — needs nothing, and the flip ours owes is the
vertex half, which is the renderer's (`PassTargets.flipY`).

**Every entry is prefixed `cel`, and the prefix is a collision guard rather than
a style.** Babylon registered an include first-writer-wins and its own library
shipped some two hundred of them under bare names, `instancesDeclaration` and
`dither` among them — so an unprefixed entry would either silently shadow one of
those or be silently shadowed BY one, depending on which module the bundler
evaluated first, and the failure is a shader that compiles and draws the wrong
thing.

**Registering the source was only half the contract.** A `ShaderMaterial`
built its bind group from the lists it was CONSTRUCTED with, so an include that
declared a sampler nobody listed was a binding with nothing behind it — see the
sampler rule in the constraints below. `SHADOW_UNIFORM_NAMES`,
`SHADOW_SAMPLER_NAMES`, `PROBE_UNIFORM_NAMES` and `PROBE_SAMPLER_NAMES` stood in
TypeScript in `CelShader.ts` for exactly that reason, until X6.1c deleted them
with the materials; ours bind exactly what their layout declares.

**Sample with `textureSampleLevel` wherever the texture has no MIP CHAIN, and
that is most of them.** WGSL's uniformity analysis rejects an implicit-LOD
sample reached through non-uniform control flow, which is what every early-out
in a post pass and every `#ifdef`'d fetch in the cel shader produces — the error
reads as a real bug and names a shader that has been correct for years. An
explicit LOD carries no such requirement, and Babylon's own WGSL post shaders do
exactly this. The shadow map, the post chain's inputs and the depth field all
carry a single level, so level 0 is not a compromise there: it is what the GLSL
meant.

**Five fetches in the game are the exception, and for them the implicit LOD IS
the filtering.** The ground albedo and its height map are painted canvases made
textures with mips and anisotropy 8 (`DynamicTexture`s until `BABYLON_EXIT.md`
X5.4d, `TextureMaker.picture` since, made as those were), and a reflection probe's
cube carries a chain — the bake's, made by `render/cubeMips.ts` to the filter
Babylon's `ReflectionProbe` used. `textureSampleLevel(…, 0.0)`
on any of the three would delete that chain — and on the height map it would
delete an argument as well, because `perturbNormal` relies on two taps a texel
apart converging with distance and states that as the whole reason it needs no
explicit fade. The other two are the water's: the foam mask is a decoded image
and carries a chain like any other, and the BED DEPTH map is the one that turns
the rule into a trap.

**An explicit LOD also turns ANISOTROPY off, and "no mip chain" is therefore
not enough to make level 0 equivalent.** The water's bed-depth map has one level
(a `RawTexture` built with `generateMipMaps: false` until X4.6d, a texture of ours
since, sampled by a sampler stating the same) — so the LOD cannot
matter — and Babylon's WebGPU sampler cache still enabled anisotropy for it,
because `BILINEAR_SAMPLINGMODE` qualifies whether or not the texture carries
mips (`useMipMaps || samplingMode === 2`) and the texture's default
`anisotropicFilteringLevel` is 4. So `textureSampleLevel(…, 0.0)` there is a
single bilinear tap where the GLSL got an anisotropic one, and `depth` changes
in the last bits. That is invisible everywhere except at the SHORELINE, where
`foamBand` is a 1.2 m smoothstep seen edge-on and about one pixel wide, so a
last-bit difference flips whole pixels between foamed and not. Measured against
the shader's own GLSL original on Harrowmead's millpond: **911 pixels along the
far shore, by up to 28/255** — small enough to pass the bank's tolerance and
loud enough to be a real difference, and flattening that one threshold took it
to zero. **The rule is about what you MEANT**: reach for the explicit LOD when a
LOD is what you meant, keep the define for the places where a derivative is, and
check the SAMPLER before assuming a mip-less texture cannot tell the
difference.

**Every `#ifdef` over a uniform declaration is another UBO LAYOUT.** The cel
shader has five defines and compiles five leftover UBOs, each laid out from the
declarations that survived the preprocessor for that variant — so moving a
uniform into or out of an `#ifdef` moves the offsets for that variant alone, and
a mistake shows up on one material on one map. It is also what makes the sampler
rule tractable there: a variant's sampler declarations sit under exactly the
defines its `samplers` list is built from, so the two halves are edited
together or not at all.

**An early `return` must return the struct**, `return fragmentOutputs;` and
never a bare `return;` — the processor appends its own
`return fragmentOutputs;` to a function it has typed `-> FragmentOutputs`, and
a bare one is a compile error. **The trailing unreachable one is fine**:
Babylon prefixes `diagnostic(off, chromium.unreachable_code)` for exactly this.
So an early-out stays an early-out, and does not have to be rewritten into a
single exit — which matters, because two of the three post passes document
theirs as load-bearing.

**A SWIZZLE cannot be assigned to, and a single component can.** GLSL's
`worldPos.xz += shift;` has no WGSL spelling — the two component writes it
becomes are the same arithmetic and the same result, and there is no way to keep
the one-liner. Reading a swizzle is unrestricted, so only the left-hand side
moves.

**There is no `mat3(m4)` conversion.** The upper-left block of a world matrix —
what a vertex stage multiplies a normal by — is
`mat3x3f(m[0].xyz, m[1].xyz, m[2].xyz)`, spelled out. WGSL indexes a matrix by
column, which is what makes that read correctly.

**A uniform ARRAY's size must be a literal or a `#define`, and a `const` will
not do**: Babylon resolves the bound out of the preprocessor table when it lays
out the leftover UBO, and a WGSL `const` is not in that table. Where the count is
already a TypeScript constant, interpolate the NUMBER into the declaration and
keep a real `const` for the loop bound — that is what `wgsl/water.ts` does with
`MAX_POINT_LIGHTS` (and what settled it, the grass's, is ours since X4.6c, where
an assembled block needs no such thing), and it avoids the define trap below
entirely.

**Prefer a WGSL `const` to a `#define` for a compile-time number.** The
processor implements a define by searching the whole shader for its NAME with
an un-anchored regex and pasting the value over every hit, so a name that is a
substring of any other identifier corrupts it silently. `const SAMPLES: i32 =
32;` is a real declaration, is legal as a loop bound, and costs nothing.

**A scalar uniform ARRAY is not laid out the way it is written.** The processor
rewrites `array<f32, N>` into an array of a `@size(16)` struct and patches
accesses with the non-greedy regex `names*[(.*?)]` → `name[$1].el`, so
`pointRange[i]` is safe and `pointRange[idx[j]]` is silently corrupt. Index a
strided array with a plain name or a literal, never with an expression
containing a `]`. A `vec3f` array needs no such care — its natural uniform
stride is already 16 — which is why `setArray3` is correct as it stands.

**A `mat3x3f` is three vec4-ALIGNED columns**, so `setMatrix3x3`'s nine floats
are repacked into 48 bytes on the way into the leftover UBO rather than copied.
Babylon does that correctly — measured, by painting the three columns out of a
debug pass — and the reason it is written down is that nothing about the
failure would be visible: a mis-packed matrix is a scrambled matrix with no
diagnostic anywhere.

**A uniform that is never written reads as ZEROS, and a sampler that is never
bound takes the draw down with it.** That asymmetry is stated in full in the
constraints below; it is repeated here because it is the rule most likely to be
tripped by a hand-written shader that declares more than the variant it is
compiling actually uses.

**WGSL has `transpose()` and has no `inverse()`.** An eye position recovered
from the rows of `viewProjection` is therefore still
recovered that way — for a NEW reason, and the difference matters to whoever
next reads it as a workaround. It used to be that a WebGL2 context runs these
shaders in GLSL ES 1.00 mode, where `inverse` does not exist; it is now that
WGSL has no `inverse()` in any version, so there is no newer dialect to
simplify it against.

**A backtick inside a shader source is a backtick inside a TEMPLATE LITERAL.**
Every shader in this tree is a JS template literal, so prose in a shader comment
that quotes an identifier the way this documentation does ends the string —
silently, as a dev-server 500 on the module, which reads as anything but a
comment. Escape the backtick or write the name bare. It is the same class of trap
as the `//`-with-a-`;` one below and it bites in the opposite direction: that one
is the preprocessor eating code, this one is JavaScript eating the shader.

## Our renderer's frame: the game's, on the game's device

**The FRAME is the game's since `BABYLON_EXIT.md` X5.4f** (`core/SceneFrame.ts`):
the scene was never rendered, and since X6.1h there is no scene at all (nor
the `NullEngine` it stood on). `Game.tick` calls `sceneFrame.render()` where it
called `scene.render()`, and it does what that did for this game, in its
order, read off Babylon 9.28's `Scene._renderFrame` and `_renderForCamera` and
the frame's logs (`plans/webgpu-ref/post.mjs`, `readers.mjs`): the frame id;
the scene's animations — the animation RATIO the particle fields' clock reads,
`Scene.animate`'s arithmetic PORTED over the loop's delta since X5.4g
(`SceneFrame.animationRatio`; `scene.animate()`, public API, until then, which
read Babylon's `getDeltaTime`) — `Scene.MinDeltaTime`/`MaxDeltaTime` and the
non-lock-step branch constants since X6.1h, the constant-delta switch the
frame's own (`useConstantAnimationDeltaTime`, the scene's flag of that name,
which the probes write); the active camera's `update()` (the frame's
camera, `SceneFrame.activeCamera`, ours since X6.1f — see below); `onBeforeRenderObservable` (the frame
sized, `ChainPasses.prepareFrame`); `onBeforeRenderTargetsRenderObservable`
(the reflection bake's share); the render id's first advance (under
`renderTargetsEnabled`, which the scene set true and nothing wrote: a constant
since X6.1h); then the camera's render — the second advance,
`updateTransformMatrix()` (the view, the projection, the frame's transform
matrix and its six frustum planes — `scene.updateTransformMatrix()`, public
API, until X6.1f, and since then `SceneFrame`'s port of it — Babylon's own
arithmetic to the bit, which the camera log, `readers.mjs camera`, holds),
the EVALUATION (the viewmodel's
render cache settled, `RenderId.evaluated`), the render targets' point again
(raised twice a frame, as the scene's was), the draw phase's two ends (our
renderer's `begin` and `end`, the glow, and the profiler's `drawWorld` and
`glow`, which the frame brackets itself since X5.4g), and
`onAfterCameraRenderObservable` (the post chain); and last
`onAfterRenderObservable` and the canvas's pass if nothing began one. Each
point is an `Observable` of the FRAME's own, named for the scene's it
replaces — Babylon's own class until X6.1h, and since then its PORT, as
written (`core/Observable.ts`: the order, `insertFirst`, the removal deferred
to a `setTimeout` and skipped by a notification in progress, `addOnce`, the
mask) — so every observer behaves as it did; there is no scene to raise
anything. **The frame's clear colour is the frame's** (`SceneFrame.clearColor`,
`scene.clearColor` until X6.1h: Babylon's default slate until the environment
writes it, `applyClearColor`), and **the page's readiness is ours**
(`core/PendingData.ts`, `Game.pending`: the scene's pending-data list ported;
`isReady` what `scene.isReady()` answered for this game, the list empty —
proven equal on every frame's begin, draw and submit at X6.1h's hook, where
both stood). What
`scene.render()` did and this does not is what nothing in a round reached —
the readiness check (nothing in a frame asks the page's), transient components, the per-frame counters
(`SceneInstrumentation`'s, which therefore stopped moving and were retired with
the profiler's report version 38 at X5.4g), the component stages,
the custom and camera render targets, Babylon's binds and clears, the
active-mesh walk (`WorldCulling`'s candidate list is retired with it), the
rendering manager, the post-process manager, the pointer pick and the dispose
queue — listed in `SceneFrame`'s header.

**The LOOP is the game's since `BABYLON_EXIT.md` X5.4g** (`core/FrameLoop.ts`):
a `requestAnimationFrame` chain that asks `FrameCap` of every refresh, samples
its clock (`FrameClock`, Babylon's performance monitor's arithmetic, so
`getDeltaTime` and `getFps` read as Babylon's did), raises its begin, runs
`tick`, and SUBMITS — the frame's ONE command encoder, made after each submit
as Babylon made its next, every pass of the frame recorded into it, finished
and handed to the queue in ONE `queue.submit` (`render/FrameSubmit.ts`) —
then raises its end, which is where `FrameHost.afterSubmit` is told. Under
`?gpu` the same encoder carries the frame's GPU timer, two empty passes of its
own as its first and last commands (`render/FrameTimer.ts`, `gpu.frame`).
Babylon's two encoders held nothing of ours from then and were submitted only
by its own resize (`_initializeMainAttachments`' begin and end of frame) until
X5.4h stopped constructing the engine.

**The DEVICE and the CANVAS are the game's since `BABYLON_EXIT.md` X5.4h.**
`main.ts` asks for the adapter (the boot's `powerPreference`, all of Babylon's
engine options WebGPU reads) and the device (NO limits, no feature but
`timestamp-query` under `?gpu` and where the adapter has it, a label of ours)
and configures the canvas's context (the preferred format, `RENDER_ATTACHMENT
| COPY_SRC`, premultiplied) exactly as `WebGPUEngine.initAsync` did, because a
shader moves if they are not: the glow blur's text is built at the device's
`maxInterStageShaderVariables`. `core/CanvasSurface.ts` owns the canvas:
Babylon's `resize` and `setSize` ported as written (the CSS size off
`clientWidth` or the bounding rect, over the scaling level, `| 0`, written only
when it moved), the scaling level `Game.applyRenderScale` sets (the render
scale's setter), and every answer about the size — the gun marker, the kit
stage's aspect, the bench's hold, the chain's frame size, `WorldCulling`'s size
gate, `GlowPass`'s kernel and the clouds' depth line all ask the SURFACE. The
frame's clock takes a sample where Babylon's engine ran
`_initializeMainAttachments` (its `beginFrame` sampled Babylon's performance
monitor): once as the boot configures the context, and at every size that
takes (`CanvasSurface.onSized`), so its deltas are Babylon's sample for
sample. What the scene's input manager did to the canvas element on
Babylon's engine — the tab index, a press and a release default-prevented and
focusing, the pointer captured, and the release Babylon made for a press that
ended without one (a blur with it held, a cancel), which focused the canvas
too — is the surface's too (`adoptInput`).
**Babylon's `WebGPUEngine` is not constructed**: the scene stood on a
`NullEngine` from X5.4h until X6.1h deleted both (`core/SceneEngine.ts`, row
"X5.4, Babylon's engine"), told WebGPU's depth range (`isNDCHalfZRange`, which
`Vector3.ProjectToRef` read off the last engine built too) and the surface's
size, so the camera's projection was Babylon's to the bit (the camera log);
the shadow maps' light matrices read that depth range off it until then, and
a constant since (`HALF_Z_RANGE`, `core/shadowWindow.ts`). **Since X6.1f the CAMERA
is ours** (`core/FreeCamera.ts`: Babylon 9.28's `FreeCamera`, `TargetCamera`
and `Camera` ported as written onto `src/math/` — `setTarget`, the view and
the roll's up vector, `PerspectiveFovLH` at WebGPU's depth range and the
SURFACE's aspect, the world matrix and `globalPosition`, and the CACHES that
decide when each is recomputed, because a recompute moves `globalPosition` and
the cache holds the up vector from before it; the inputs, the inertia, rigs
and the orthographic modes, which this game never reached, are named in its
header and not ported), it is the FRAME's active camera
(`SceneFrame.activeCamera`, which `CameraSystem` sets) and the frame computes
its transform and planes (`SceneFrame.updateTransformMatrix`,
`Frustum.GetPlanesToRef` on `src/math/plane.ts`): **a reader of the view, the
projection, the transform or the planes asks the frame**
(`SceneFrame.getViewMatrix`/`getProjectionMatrix`/`getTransformMatrix`,
`Game.frustumPlanes`). Gone with the `WebGPUEngine` (X5.4h): its
main depth (the canvas pass's is `ChainPasses`'), its resize frames (a flush,
a pass on the swap chain's texture that loaded it and cleared that depth, a
submit), its clear quad, and the shadow maps' wrapped views (`ShadowBindings`
handed the Babylon cel materials, which neither drew nor compiled, no texture).
**A lost device is answered by the PAGE, not by the renderer** (X5.4i,
`Game.deviceLost`): the loop stopped, our renderer, the chain's passes, the
frame's submit and the lamps' atlas disposed between frames after the last
submit (each `dispose` destroys AT ONCE, the teardown's exception to
"destroyed after the frame's submit"), and the page reloaded to the menu — or,
a second time inside `CONFIG.graphics.deviceLossWindow`, the boot's "No
graphics device" plate (`docs/game.md`, "A lost device"). Nothing of ours is rebuilt in place; that is
`FINDINGS.md` 74.

**Our renderer (`src/render/`) owns everything it draws with**: the frame's
uniform buffer, every bind-group layout and every pipeline, the frame's own
TARGETS and PASSES (X5.4e, below) and the post chain's (X5.4f, below). Its
`FrameHost` (`render/frameHost.ts`) is the game's frame's (`SceneFrame.host`),
and nothing it hands over is Babylon's: the device is the game's (X5.4h), the
encoder and the end of frame the game's loop's (X5.4g). **Nothing in the
directory names a Babylon type since X5.4h**, which deleted the seam
(`render/babylonSeam.ts`, `BabylonEngineSeam`) with its last item, the
device. **Every Babylon INTERNAL the renderer reached was on the numbered list
in the seam's header** (`BABYLON_EXIT.md` rule 4) — NONE since X5.4h; ONE from X5.4g, the device (1); TWO from X5.4f, with the upload encoder (9). At X3.2 there were five: the device, the lazily-started
pass, the bundle list, the pass's attachment wrapper, and the render
target (its identity and its flip). X3.3a added three: rendering group 0's
`onBeforeTransparentRendering`, a texture's own `GPUTextureView`, and the
sampler out of Babylon's own sampler cache. X3.3c added a ninth: the upload
encoder Babylon submitted ahead of the frame's draws, which the cluster cull is
recorded into (`FrameHost.prepareEncoder`, below). X3.5 added a tenth: the
group's `_renderAlphaTest`, WRAPPED while the main pass's group 0 renders, so
a draw can land between its opaque and alpha-tested lists (below). That list
only shrinks after Phase 3: X5.3d retired 6 and 10, X5.4f 2, 3, 4, 5, 7
and 8 with the last passes of Babylon's they reached, the post chain's,
X5.4g 9 with Babylon's submit, and X5.4h 1 with Babylon's engine. Two older touches in one file
(`FrameProfile`'s: Babylon's timestamp query, and a patch on a Babylon class's
prototype, a value this directory may not import) were never the renderer's
and were retired at X5.4g with the instruments they fed (report version 38). A third, `webgpuLeaks`' (`_deletePipelineContext`), was deleted at
`BABYLON_EXIT.md` X5.4b, Babylon releasing no effect after the boot. `FrameDepth`'s, the fourth, left at
`BABYLON_EXIT.md` X5.2d (it read the frame's depth by Babylon's public getter),
and the file itself at X5.4e, the depth being ours.
`ReflectionSystem`'s two (`_releaseRenderPassId`, `_removeDrawWrapper`) went
with Babylon's bake at X3.7c.

**The FRAME is ours, and so is every pass before the post chain**
(`BABYLON_EXIT.md` X5.4e). `render/FrameTargets.ts` makes the frame
(`rgba8unorm`) and its depth (`depth32float`), the glow's mask (`rgba8unorm`)
and its blur's five (`rgba16float`), each as Babylon's `RenderTargetTexture`
made the target it replaces — one level, one sample, usage 23, viewed whole,
zero-filled when made — and remakes one where its owner resized Babylon's: the
frame and its depth when the render size moves (`ChainPasses.prepareFrame`, as
the frame starts), the glow's six on every `GlowPass` resize (a size or rung
change; Babylon's `resize` remade a target whatever its size). The renderer
records the passes into the frame's encoder (Babylon's upload encoder, item 9,
until X5.4g made it ours, `render/FrameSubmit.ts`), after the prepares, each with the load ops and clear values Babylon began it with, read
off the device at the parent (`plans/webgpu-ref/post.mjs`' whole-frame log):
at the draw phase's END the MAIN pass — its colour cleared to the frame's
clear colour (`FrameHost.clearColor`; the scene's until X6.1h), its depth to
1 — every frame the camera draws, whatever is to draw; then, from the same
end, the MASK (`recordGlowMask`: cleared to black with alpha 1, the frame's
depth READ-ONLY) and each pass of the BLUR (`glowBlurPass`: cleared, no depth).

**A pass LOADS and STORES only what something reads.** A tiled GPU — every
phone's and tablet's — draws in memory of its own, and each load and store is
the whole attachment carried from or to main memory; a desktop's GPU barely
notices, so no reading taken there says a pass is free. Four that carried
something nobody read are gone: an opening pass that cleared the frame and
stored it for the main pass to load, a depth on the canvas's pass, the mask
storing again the depth it only tests, and a load under a draw that covers the
whole target (the canvas's and the blur's). So **every pipeline in the glow's
mask writes no depth** — the pass is read-only, and one that did would be
refused. The post chain, whose passes are ours too
since X5.4f and recorded after these in the same encoder (`ChainPasses`,
below), reads them; `gpu.frame` and `present` kept Babylon's meaning, every
pass inside its timer and its one submit and Babylon's RENDER encoder,
submitted after, holding nothing — until X5.4g made the encoder, the submit
and both measurements ours (`docs/profiling.md`). **So nothing clears but our
passes**: `Game` held `scene.autoClear` AND `autoClearDepthAndStencil` false
from X5.4e until X6.1h deleted the scene, and the camera has no
`outputRenderTarget` (X5.2d's field, deleted) — with no output target,
Babylon's only clear would have been one of the CANVAS at the frame's first
bind, a pass no frame before had; the camera's own render bound nothing
(`Scene.render` handed it `bindFrameBuffer` = "has an output target"). The
canvas's boot frames keep X5.2d's state (what the swap chain hands over).

**A draw into a pass of BABYLON's was QUEUED into Babylon's order, never
issued** — the main pass, the mask and the blur until X5.4e, the post chain's
until X5.4f; no draw of ours is in a pass of Babylon's since, the rule below
being the history of why every `FrameDraw` still sets everything it uses and
changes none of the four. Under
`compatibilityMode = false` Babylon did not draw into the pass as it went.
It recorded render bundles into `engine._bundleList` and replayed the list
into the pass when the pass ENDED. A raw `pass.draw` from an observable
would therefore land BEFORE every Babylon draw already queued in that pass,
however late the observable fires. `FrameHost.queue` adds an item to that
same list (`addItem({ run })`). The item closes the open bundle and is run
in order, with the real encoder, at the pass's end. Two consequences
follow:

- The bundles around an item reset the pipeline, the bind groups and the
  vertex and index buffers, so **a draw sets every one it uses** — which in a
  pass of our own is owed for the same reason: the draw before it may have
  left any of them.
- They do NOT reset the viewport, the scissor, the stencil reference or the
  blend constant, and Babylon re-emitted one only when its own cache thought it
  changed. So **a `FrameDraw` changes none of the four**, or restores each:
  one left changed was Babylon's next draws drawn with it.

**The main pass is the renderer's own, recorded at the draw phase's END**
(`FrameHost.onDrawPhase`, X5.4e): the frame tells the draw phase's two ends
(`begin`: the fill and the prepares; `end`: the opening clear and the main
pass, every point in its order) and nothing else, Babylon drawing nothing
between them. The draws are RECORDED where Babylon RAN its queue — the moment
the next pass of the frame began, the glow's mask's, which is right behind the
end. Until X5.4e the main pass was BABYLON's and told apart by its TARGET —
the one bound as `onBeforeDrawPhaseObservable` fired (the camera's
`outputRenderTarget`, since X5.2d; the post chain bound the ink's input there
before), the points told at the draw phase's end with that same target bound
(`FrameHost.onMainPass`, item 5). Until X5.3d a GROUP counted only if it
finished into that target before the phase ended, because the glow's mask and
every shadow pass Babylon drew (the map editor's build's world maps and lamps'
atlas, the last) drew rendering group 0 too, and the glow renders its mask from
`onAfterDrawPhaseObservable` ITSELF — whether its group 0 fell inside the
window depended on which observer was added first, and the review of X3.2
found the renderer safe only because `Game` happened to build it before
`GlowPass`. No pass of Babylon's draws a group since X5.3c, and the seam
reaches none since X5.3d (items 6 and 10 retired).

**The glow's MASK is a pass of the renderer's own, ASKED for by its rules'
owner** (X3.6d; ours since X5.4e). `GlowPass` decides when (the draw phase's
end, after the main pass) and at what size, and asks `Renderer.recordGlowMask`
(through the `GlowDraws` `Game` hands it), which records the pass: the mask
cleared, the frame's depth read-only, the mask's draws (`addGlowMask`, then
`addGlowMaskBlended`) FIRST, where Babylon's open was announced from inside its
clear, and the late ones (`addGlowMaskLate`, the weapon's lit parts) LAST, where
its close was announced inside its unbind — Babylon drew nothing between them
since X5.3c. Its pipelines are built against `GLOW_TARGETS` (the same values as
`FRAME_TARGETS`, stated apart because they are true for another reason), and
the target is made from them; a mask not made yet is the one pass it cannot
record, refused with the main pass's rule and listeners of its own
(`onGlowMaskRefused`). It draws only on a frame whose `begin` filled the frame,
and it binds the main pass's group 0: the mask is drawn from the same camera,
in the same submit, so the frame block written once for the main pass is the
mask's too. `begin` fills the frame when either pass has a draw, and a
`FramePrepare` is handed the `FrameContext` (its fourth argument) to ask
whether a draw can bind this frame (`WorldGlow`'s verdict).

**The glow's BLUR is ours too (X5.2b; its passes since X5.4e), and ASKED for
the same way.** `GlowPass` asks for each of its five — the box filter's
`glow.down` on `low`, then `glowNearH`, `glowNear`, `glowWideH` and `glowWide`
— and our `GlowBlur` (`render/GlowBlur.ts`) writes the pass's block, makes its
bind group and draws in a pass `Renderer.glowBlurPass` begins around it,
loading its target with no depth, as Babylon's `bindFramebuffer` began one,
against targets made as `GLOW_BLUR_TARGETS` states (`rgba16float`, no depth,
one sample, flipped). It reads no frame of ours, so it is recorded whether
`begin` filled one or not. So the passes are what they were — each loads its
target and is ended — and a pass whose program is not built yet is not begun at
all. **That skip is a known live difference, accepted by the owner
on 2026-11-08** (`BABYLON_EXIT.md` X5.2's row "a DPR change in play"): Babylon
compiled a new width synchronously at its first draw (`createRenderPipeline`),
taking the hitch and drawing the bloom, where ours compiles off the frame — so
after a device-pixel-ratio change in play (a browser zoom, the window moved to
another monitor) the ink composes NO bloom for the ~3 frames the new widths
compile, the resize having recreated the glow's targets zero-filled. A ratio
changed in the MENU is the same difference: its widths are declared after the
round's list was taken, so the warm-up does not wait for them, and a round
reaching play before they are built skips the same way.

**The POST CHAIN is the third (X5.2c1; WHOLE since X5.2d), and it is a HOST of
declared stages, not a pass a module owns.** `render/PostChain.ts` holds an
ordered list of `PostStage`s — the ink (X5.2d), FXAA, the shafts (one a rung),
the blur and the grade (`CelInk.stage`, `Fxaa.stage`, `volumetricStages`,
`MotionBlur.stage`, `PaperGrain.stage`), with no Babylon pass before them —
each DECLARING its program as Babylon compiled it (`shaders/wgsl/celInk.ts`,
`fxaa.ts`, `volumetrics.ts`, `motionBlur.ts`, `paperGrain.ts`, the parent's
device text character for character), its uniform block and its `fill`, its
extra bindings (the frame's depth; the ink's glow mask and two blurred
targets; the shafts' shadow maps and cloud field, each with the sampler it is
read with), the sampler it reads its input with (the consumer's, made from the
stage's descriptor, never the target's), whether it is `active()`, and whether
it reads its input point-wise or across a neighbourhood; the host opens a pass
per active stage in list order, the first reading the FRAME and each other the
one before's output, the LAST given the canvas and any other a target of the
chain's POOL — one a pass POSITION, so each pass of a frame writes a target of
its own as each Babylon pass had an input of its own, bound (the whole target
as the viewport) and cleared to the frame's colour as Babylon's `activate`
bound and cleared the input of a reader at its defaults, which every stage of
ours was — nothing a stage holds names its output, its place or the canvas,
which is what keeps the door open for two neighbours to be FUSED later (a
fusion drops the 8-bit rounding between them: never byte-exact, a later
`Picture change:`). The passes are Babylon's, opened by the Babylon-side owner
`shaders/PostPasses.ts` with public API, after the camera's render
(`onAfterCameraRenderObservable`), until **X5.4f made them ours**
(`render/ChainPasses.ts`, recorded into the frame's encoder — Babylon's until
X5.4g, ours since — after the frame's own): a pool target is made as `PostPasses` made its
`RenderTargetTexture` (`rgba8unorm`, one level, usage 23, viewed whole, remade
when the render size moves) and its pass begun as `bindFramebuffer` and
`clear` began one — the colour cleared to the frame's clear colour, no depth,
labelled `PostProcessRTT-<reader> - RenderPass` — whether or not its stage
then draws; the canvas's pass is Babylon's MAIN pass — the swap chain's
current texture, viewed as `ViewDescriptorSwapChain` described it, cleared to
transparent zeros, and no depth, labelled
`MainRenderPass` — begun EXACTLY ONCE a frame: by the last stage, or, on a
frame no stage reached the canvas, empty at the frame's end
(`ChainPasses.finishFrame`), where `Scene._renderFrame`'s closing
`restoreDefaultFramebuffer` began Babylon's. **The chain reads OUR frame**
(`FrameTargets.frame`, X5.4e; the scene drew STRAIGHT INTO a frame of
`PostPasses`' from X5.2d — a `RenderTargetTexture` made as Babylon made the
ink's input, held as the camera's `outputRenderTarget`, which the scene bound
and cleared itself — until X5.4e made the frame and its passes ours, above),
sized to the render size as the frame starts (`onBeforeRenderObservable`, by
`ChainPasses`, which reads it; `PostPasses` until X5.4f) and named for the stage that reads it
(`PostProcessRTT-celInk`, as Babylon named the ink's input: the label the
frame's main pass wears). No
Babylon `PostProcess` stood on the camera, so `_finalizeFrame` returned at once. The canvas was opened with
`restoreDefaultFramebuffer`, as `_finalizeFrame` opened it for Babylon's last
pass, and the last stage's draw went in through `Renderer.postStageOpened`
(`passIs` against `canvasTargets`: the swap chain's format, the ENGINE's
`depth32float`, written with compare `always` as Babylon's last pass wrote it,
not flipped), until X5.4f: the canvas's pass is begun from those targets since,
so the stage takes its pipeline by construction. **The canvas's own clear is never seen in a round**: the last stage
overwrites it whole on every frame the chain draws, and on a boot frame before
the chain's pipelines are built it holds what the swap chain hands over
(transparent zeros) where the scene's opening clear left the clear colour —
X5.2d's picture change, the owner's decision (`BABYLON_EXIT.md` row "X5.2, the
boot canvas": accepted as the plan designs it, no stand-in). Its pipelines are on the round's declared list ("the post
chain"); the probe (`plans/webgpu-ref/post.mjs`) reads every pass and draw of
it the same as the parent's but the three fields a draw of ours always differs
in, for the shafts the descriptors of their two shadow maps' view and sampler,
which are their owner's, and the two passes the frame's own clear moved
(`post-expected.txt`).

**A draw lands at one of SIX points of the main pass** (`DrawPoint`), five of
them about rendering group 0, and in this order every frame.
**Since X5.3d all five of the group's are told at the draw phase's END, in this
order** (below): Babylon drew nothing in the group, so nothing of Babylon's
fell between them, and each list is where the group's list it was named for
began:

- **`"beforeAlphaTest"`: where the group's opaque meshes end and its
  ALPHA-TESTED meshes begin** (X3.5). Babylon had no hook there, so until
  X5.3d the seam WRAPPED the group's `_renderAlphaTest` while the main pass's
  group 0 rendered (item 10) and fired the point before the call that handed
  it the `_alphaTestSubMeshes` list — or, with that list empty, immediately
  ahead of `"opaque"`. **The LANDFORM is drawn here** — the floor, the
  rim and the road merge — because the turf is a blend at `"opaque"`, behind this
  point, that writes no depth and must land on a floor already drawn ("The
  turf", above). **The one run of the zones, the blades and the water is first here**
  ("The one run"). **So are the blocks and the
  scatter, AHEAD of the
  landform** (since X3.5's measurement): a
  building drawn first spares the floor behind it its shading. **And the
  emissive PALETTE, FIRST of all** (X3.6e): Babylon's opaque queue drew it
  ahead of every surface of ours, and first among ours keeps every
  equal-depth tie with its own wall going the way it went ("The palette,
  ours", under the glow).
- **`"afterSurfaces"`: right behind the whole of `"beforeAlphaTest"`, in the same
  slot of the host's**, whatever order anything was added in, and still ahead of
  the alpha-tested list (X4.5b). It is the one place after EVERY opaque surface,
  Babylon's and ours, and before everything blended, the turf included. **The
  SKY is the one draw here** ("The sky"). A list of its own rather
  than the last of `"beforeAlphaTest"`'s, because that list is in the order it
  was installed and a world's install comes after the session's constructor.
- **`"opaque"`: where the group's opaque and alpha-tested meshes end**, before
  anything blended in it. **No opaque draw of ours goes later**, because
  the blended surfaces write no depth: an opaque wall drawn after the
  glazing or the water in front of it paints over them. The point was the
  FIRST of the things Babylon's `RenderingGroup.render` does after its
  alpha-tested list — its sprites, its particles, and
  `onBeforeTransparentRendering` — so the seam hooked the sprites and that
  last slot until X5.3d, and the particles' observable until X4.7d (with
  Babylon's particles there, the slot alone was too late: a wall drawn there
  would have painted over every particle in front of it). Every field of
  ours is drawn at `"particles"`, right behind this point.
- **`"particles"`: right behind the whole of `"opaque"`, in the same slot of the
  host's** (X4.7c), whatever order anything was added in, and so behind the turf,
  which is added at `"opaque"` at every install — a draw added at `"opaque"` at
  `Game`'s construction would land AHEAD of it. **Every particle field is the one
  draw here** ("The particles, ours": the ash), in creation order: where the
  group drew its particle systems.
- **`"beforeBlended"`: past the group's particles, where its transparent list
  began.** The one back-to-front run of the glazing and the fades is the one draw
  here (`FarthestRun`, X4.6e).
- **`"afterGroup"`**: after the group has been queued whole, blended meshes
  and all, and before any group above it — none holds anything since X4.3d.
  **The player's whole WEAPON is drawn here** (X4.3c, X4.3d — the one draw at
  this point): the kit card first, where it was the last of group 0's blended
  queue, then the opaque parts, where the viewmodel's old group 1 queued them,
  then the optics' glasses, where that group's blended queue drew them ("The
  weapon, ours").

**Babylon visits no EMPTY group, and no draw of ours needs it to** (X4.5a, the
owner's decision of 2026-10-31). `RenderingManager.render` skips a group whose
`_empty` is set and raises no observable for it, so with nothing of Babylon's in
group 0 none of the group's own hooks would run, silently. **So the renderer
records every point together, in their order, at the draw phase's end**
(`Renderer.end`, told by the seam's `onDrawPhase`; until X5.4e the seam's
`onMainPass` told them into Babylon's pass): no internal, and ahead of the
glow's mask, which hangs off the same observable, because it was inserted
first. No group above 0
holds anything, so where the group would have been and that point are the same
place. Until X5.3d it did so only on a frame the group was NOT visited, and a
frame Babylon did visit it told each point inside it (items 6 and 10, the group
and sprite observables), so every point kept its exact place among Babylon's
lists while Babylon still had meshes there; the last of them went with the map
editor's build at X5.3c, the Phase 4 gate and X5.3a's draw log having measured
a round to visit the group on no frame in any state, and X5.3d made this the one
path. **Measured** (X4.5a): a map stating no
`sky`, over the menu with the kit screen up, group 0 visited on 0 of 30 frames,
draws queued on all 30, and the frame byte-equal to the same frame with the sky
up; at the parent, that frame lost the card and the weapon (97% of its pixels)
and a DEV build warned of it. `Renderer`'s `seamWarned` and `Game.applySky`'s
warning went with the fault. **And a frame with nothing of ours
COMMITTED does no work at all**: each draw states whether it has anything
(`Renderer.add`'s `Active`; the weapon's while a segment is committed), and
`begin` skips the fill, the view-projection, the upload, the textures, the
bind groups and the prepares when none has — the menu with no kit screen up, the
sky's draws asking whether a map stands (see "The sky") —
while the next frame that has something does all of it afresh, so nothing
binds a value a skipped frame left stale.

**Nothing of Babylon's draws in the frame, and since `BABYLON_EXIT.md` X6.1c nothing
COULD**: no material is a Babylon object (`shaders/MaterialKey.ts`) and no
Babylon declaration of a shader of ours is left, so the DEV counter that held
it there went with them (`core/babylonCompiles.ts`, the draw log's arm of it
RETIRED). From X5.3d until then: `Game` wrapped the engine's
`createEffect` and `createComputeEffect` from its construction, and every
effect compiled after that — a Babylon draw cannot happen without one — was
counted and said as a console WARNING; the draw log read the count in every
state and failed a run where it was not 0. What the engine compiled for itself
while it was built (`clearQuad`, the clear quad's own) was not counted. It was a
warning and not an error because an instrument compiled on purpose:
`shaders.mjs` compiles every cel variant. (The harness's readiness wait,
`scene.isReady()`, compiled Babylon's `default` material for the collider
meshes, which wore none — one a page — until X5.3e took the meshes away.)
It is what let the cel program's Babylon declarations (`celVertex`,
`celFragment`) and the factory's per-frame pushes into Babylon materials stand
as recipe keys and nothing more, until X6.1c deleted both. While Babylon still drew in the
group, the rule was: every opaque draw of Babylon's in the group landed BEFORE
an opaque draw of ours, and of the rest, **between two draws that both WRITE depth** that changes only which of
two surfaces at EXACTLY the same depth wins under `less-equal` — in the
PICTURE (the palette's ties are tabled in "The palette, ours", under the glow).
**A draw that writes NO depth is another matter**: nothing stops a
later surface painting over it, so whatever is drawn OPAQUE first without
writing depth is drawn over by every surface of ours behind it. Since X3.5
that includes the FLOOR. **So a mesh that lies on the floor and
writes no depth must be BLENDED, on group 0's ALPHA-TEST list or at `"opaque"` (the
turf), never on the opaque list**, or the floor paints over it every frame —
a rule anyone adding a decal, a mark or a sheet on the ground can break
without touching the renderer (`CLAUDE.md` states it). The sky writes none
either, and stands at the far plane, drawn after every opaque surface
(`"afterSurfaces"`). **The turf lands after the blocks too**, as it did when Babylon's
opaque list drew them: where its sheet floats over a slab laid level with the
floor, it blends over the slab's edge (Greyfen's `crossing` row, a grave
ledger). From X3.3c to X3.5 the blocks drew after the turf and hid that; the
order since puts back Babylon's picture (the row against `?babylonworld`, a switch X3.7b deleted). In
the GPU's time the order is the point: `Game`'s front-to-back sort no longer
reaches the blocks or the landform, so the loose props are shaded before the
buildings that hide them, but the floor no longer is — measured at X3.5, the
blocks drawn ahead of the landform took 4-7% off `gpu.frame` on the paths of
Greyfen, Sarab and Cinderhaven (`FINDINGS.md` 61 holds what is left).

**The world's DEPTH, first** (`WorldBlocks.drawDepth`, `render/depthOnly.ts`).
The near blocks' shapes are laid ahead of everything lit, writing no colour, so
a pixel is shaded for the wall that is seen and not for the four behind it. The
bands do not do this: they order SURFACES by their middles, and in a hall every
merged surface is in one band, drawn in whatever order it was cut. **The picture
is the one without it, by construction**: the shape is stood back a hair, so the
nearest surface's colour draw passes over it, a tie still going to the later
draw. Four rules hold that. A shape is laid only where its colour WILL be drawn
that frame, or it is a hole. It is drawn by the group's own vertex stage, or a
leaf in the wind is laid where it is not. A pixel stage that DISCARDS (a road
cut at its rim) is never laid. And nothing that writes a colour goes ahead of it
(`"beforeWorld"`). It stops at `CONFIG.graphics.clusters.depthReach`: a group's
culled list is written band by band, so its front is its nearest surfaces, and
any front is safe to lay. The scatter is not in it, its own shapes costing about
what they saved. Measured (4070 Ti SUPER, a tablet's settings, `gpu.frame`
paired in one page), 1080p and then a tablet's pixels: Skarnvik's mill -24 to
-37% and -17 to -28%, Greyfen's middle -37% and -21 to -27%, Hollowmere's 0 to
-11%, Sarab level; and with no reach Sarab is 9-26% SLOWER.

**The attachments are stated ONCE** (`render/targets.ts`, `FRAME_TARGETS`).
A pipeline is compiled AHEAD of the frame that draws with it, so its formats
must be known ahead. What the frame draws into is NOT the canvas: it is the
FRAME, our renderer's target (`FrameTargets.frame`, made from `FRAME_TARGETS`
since `BABYLON_EXIT.md` X5.4e; `PostPasses`' render target from X5.2d, and the
post chain's first target, `CelInk`'s input, before — the frame is made as that
input was). So the frame is:

- one `rgba8unorm` colour attachment (a post-process's default);
- one sample (`antialias: false`);
- `depth32float` (`stencil: false`; `plans/webgpu-ref/depth.mjs`);
- a TEXTURE, which Babylon drew upside down so a later sample reads it the
  GL way up — and ours is drawn the same way, so every pipeline stays as it
  was.

`flipY` is that last fact. Every vertex stage of ours negates clip-space y
under it, or its picture is mirrored against everything Babylon drew into
the same target. **The flip reverses the winding too**, so `PipelineCache`
derives the front face by Babylon's rule rather than taking one. A mesh in
this left-handed scene is born `CounterClockWiseSideOrientation` (`Mesh`'s
constructor), which faces the eye wound `"ccw"` on screen, so its front face
is `"ccw"` on screen and `"cw"` under `flipY` (`Material._preBind`, the
engine's "Front face"). `PipelineState.reversed` is the other orientation,
Babylon's `ClockWiseSideOrientation`, which Babylon also reaches for a world
matrix with a negative determinant. A pipeline with a hand-stated front
face would cull the world's front faces in one of the two kinds of pass.
**X3.2 had this the wrong way round, and its test could not see it**: the
test triangle was authored to the rule it tested. The first real mesh drawn
(X3.3a's blocks) was what found it.

**The main pass is made FROM `FRAME_TARGETS`, so it takes every pipeline built
against them by construction** (X5.4e; until then `Renderer` checked BABYLON's
open pass against them on every frame, `FrameHost.passIs`, and a pass that
differed drew nothing — the bundle trap, where one pipeline whose attachment
state the pass cannot take poisons the bundle and blacks out the frame; that
check stood for the post chain's passes, Babylon's until X5.4f, which are begun
from `POST_TARGETS` and `canvasTargets` since). What is left to
refuse is a frame whose targets are not made yet with something to draw.
**Drawing nothing is a HOLE wherever ours stands in for Babylon's**, so every
`onRefused` listener is told on the frame it happens: `BlockHandover` stops
our side and fails the world (`Game.worldFailed`, after the task in hand),
since X3.7b there being no Babylon mesh to give a block back to. The refused
frame is the one drawn without them, and the last of the round. No frame draws
before `ChainPasses` has sized the targets, so this is a backstop, not a path.

**The frame's uniforms are ONE block, declared once and filled by a pull.**
`render/frame.ts`'s `FRAME_BLOCK` is group 0, binding 0 of every program.
It holds the cel fragment's frame (`celFragment.ts` includes it) plus the
vertex stage's share: `viewProjection` and the wind. Those are declared now
so that a vertex stage arriving later reads offsets that already exist. The
values are a `FrameUniforms`: one tight `Float32Array` per field, named as
the shader names it, made once and filled in place.

- **`CelMaterialFactory.fillFrame`** fills everything the factory
  publishes, with `ShadowBindings.fillFrame` and the irradiance volume's
  binding beside it. It runs as the main pass begins, and only when
  something will draw.
- **It is a PULL off the fields, never a push or a read of a material.**
  Half of what a cel material holds is never pushed. The shadow matrices
  are rewritten in place by their owners (a generator's by Babylon, until
  X5.3d deleted them). The clouds,
  the flash, the lamps' slots and the GI vectors are rewritten in place by
  their owners. A copy taken off the fields cannot miss a change; an
  interceptor on the setters would.
- **The CONFIG-derived values are module constants in `CelShader.ts`**
  (`windShape`, `surfaceLook`), and `fillFrame` reads them: one statement
  (the Babylon materials' `applyWind` and `applyEnvironment` read the same
  copies, until X6.1c deleted every push into a material).
- **`viewProjection` is the host's** (the frame's transform,
  `SceneFrame.getTransformMatrix()` — `scene.getTransformMatrix()` until
  `BABYLON_EXIT.md` X6.1f ported the camera and the scene's
  `updateTransformMatrix`), as Babylon's own `ShaderMaterial` took it. The
  factory never had it.

**The byte layout is computed, never written.** `render/wgsl/layout.ts`
places each field by WGSL's uniform-address-space rules, from the same data
the WGSL is assembled from, and `FrameUniformBuffer` copies by that plan.
**Every array member is declared `@align(16)`.** The uniform address space
REQUIRES an array at a multiple of 16, and WGSL aligns an array of
`Strided_f32` like an `f32`, so an array after a member ending off a 16-byte
boundary would be rejected. The frame block never put one there, which is
the only reason the module compiled without it.
When X3.2 landed, a compute shader declared the frame block exactly as
every program does and read back all 869 floats. It was run twice, once
with a unique value in every float and once with the real frame, and every
float matched both times.

**One buffer is one pass's frame.** A `writeBuffer` lands before the next
submit, whichever pass reads it. So a probe's bake, whose eye and
`opaqueAlpha` differ, has a buffer of its own (X3.6c, `ProbeBake`, filled by
`CelMaterialFactory.fillBakeFrame`), never a second write to this one — and
its six faces' cameras reach that one buffer through staging slots copied
in the encoder ahead of each pass, never a second write to it either.

**The frame's TEXTURES are the rest of group 0, pulled the same way**
(`render/frame.ts`, `FRAME_TEXTURES`): every shadow map, the lamps' atlas,
the flash map, the cloud field, the foliage map and the irradiance volume's
seven. Each is pushed onto every cel material as shared state, so it is one
bind group a frame rather than one per material.

- **`CelMaterialFactory.fillFrameTextures`** hands over the very objects it
  binds (`ShadowBindings.fillFrameTextures`, the volume's set), every one an
  `OwnTexture` of OUR renderer's read where it lies: every map
  `ShadowBindings` holds as its `own` (the world's since X3.6a), the lit
  texel where a map is off and the clouds' field (`TextureMaker`'s since
  X5.4d) and, since X5.1b, the irradiance volume's seven
  (`render/GiCompute.ts`). No frame texture is a `HostTexture` any more.
- **A handle is read EVERY frame**, its view and sampler as its owner holds
  them now — every one our renderer's since X5.4f (a texture the HOST owned —
  the post chain's pool until X5.4f; the glow's targets, the frame and
  `FrameDepth`'s wrapper until X5.4e — was resolved by the host,
  `FrameHost.bind`, into Babylon's own `GPUTextureView` and the `GPUSampler`
  out of Babylon's own cache). So nothing is copied (`BABYLON_EXIT.md` rule 5), and a texture
  its owner replaces — a quality change re-creates a shadow map — is picked up
  on the next frame.
- **A bind group is re-made only on the frame a view or sampler changed**
  (`render/HostBindGroup.ts`, which builds it from the group's DECLARED
  entries by the numbering the WGSL is declared with, `firstBindings`).
- **A handle not published yet is null, and the frame draws nothing that
  binds it**, as a Babylon material with that sampler unbound drew nothing.
  A host texture not READY binds Babylon's empty texel of its kind (ours
  since X5.4d), as Babylon's own bind did, and so does the foam while it decodes (ours, the
  same texel). **A material's own texture not ready** — a ground's, whose
  mips wait on the mip pipeline ("The textures the game paints") — has no
  view, so its group is not made and the draw draws nothing: what Babylon did
  with a material not ready, skipping the mesh. It is procedural, made on a
  canvas at build time, and in practice ready at once.

**A cel material reaches our side as its RECIPE, never as itself**
(`render/celMaterial.ts`, `CelMaterialFactory.celRecipe`): its variant, its
depth bias (`zOffsetUnits`) and its own block and textures — group 1, what a
material is born with from its own spec. **Every per-material value is set
through the factory's `own`** (`ownTexture` for a texture), which writes it
into the material's recipe — and, until `BABYLON_EXIT.md` X6.1c, set it on
the Babylon material in the same statement, so a value our side lacked could
not be one Babylon's had. Since X6.1c the recipe is the ONE holder: a
material is a key of ours (`shaders/MaterialKey.ts`) and holds no value at
all. A TEXTURE has been kept in the recipe alone since X5.4d (`ownTexture`
makes the picture our texture, `TextureMaker.picture`). The recipe is kept only
by the getters whose meshes our side takes: `getWorldCel`, `get`,
`getGlossy`, `getTranslucent` and `getGroundTextured`. A rewrite after birth
moves `materialEpoch` (`setGroundSpec` re-applies the ground's sheen), and a
reader re-copies the blocks when it moves.

**Pipelines are built with `createRenderPipelineAsync` and cached**
(`render/PipelineCache.ts`). The cache key is the shader variant (both
modules' label, entry point and CODE — the code is the identity, since a
label is not trusted to stand for it), the vertex layout, the targets and
the fixed-function state. So a compile never stalls a frame,
and a caller asks ahead. The same cache builds the COMPUTE pipelines
(`compute`, `createComputePipelineAsync`), and it COUNTS every compile it
starts, in flight and settled (`CompileProgress`), which is what the
building card's warm-up waits on — beside the round's DECLARED list
(`Game.roundPipelines`: every draw of ours a round can use whatever its map,
asked once at `Game`'s construction, waited on by name; `BABYLON_EXIT.md`
X4.4e). **Once the card is down the cache is SEALED** (`seal`, from
`finishBakeWait` to `teardownMap`): a compile it starts then is one nothing
asked before the round, a hitch in play, and a DEV build warns, naming it —
but for the one ask its asker states the seal allows (`get(spec, unsealed)`):
a device-pixel-ratio change's new glow blur widths, up to ten
(`GlowBlur.declare`, X5.2b), the bloom skipped while they compile.

**Every RENDER pipeline's layout is EXPLICIT**, built from the bindings the
assembly reports, never `"auto"`. Layouts are shared by their entries, so a bind group made for
one pipeline binds into any other whose group has the same entries. The
frame's group does whenever both stages see it alike; a material's group
differs per variant. Modules are cached by their CODE, never their label,
and a compile that fails is not cached. A binding the two stages declare
differently is refused when the layout is built. A texture binding is laid out as filterable
`float` with a filtering sampler, and a `texture_depth_*` one as `"depth"`
(the post chain's frame depth, X5.2c1). Any other unfilterable format
bound later owes its binding a field saying so, or the layout refuses the
view. None of the sixteen the cel program binds is either: every shadow map
is `rgba16float`, the lamps' atlas `r16float`, the cloud field `rg8unorm`,
the volume `rgba16float` and `rgba8unorm`, and the ground `rgba8unorm`. A
STORAGE binding (the pulled vertex stage's arrays and transforms, X3.5b) is
laid out `read-only-storage`, and no pipeline binds a vertex buffer.

**The world's BLOCKS are drawn by our side, in the MAIN pass, in every
build** (`BABYLON_EXIT.md` X3.3a, X3.3b and X3.3c) — **and since X3.5 its
LANDFORM**: the floor's patches (the borderland's too), the rim's runs and
the map-wide road merge. X3.3a and X3.3b proved
them behind a DEV switch, `?ourworld`, against the bank Babylon drew without
it; X3.3c took the switch out. The world's directional shadow maps are our
side's since X3.6a, the lamps' atlas since X3.6b, the reflection bake since
X3.6c and the emissive palette's share of the glow's mask since X3.6d
(below). **And since X3.7b NO MESH is made of any of it**
(`BuildOptions.onSurface` answering for each surface), **and since X6.1g no
build makes a mesh of anything** (`worldRecords`; a round's `GameMap.visuals`
were the glazing until X4.6e, and the list and `SurfaceRecord.visual` went at
X6.1g): the records (`GameMap.world`) stay complete, and **THE WORLD DRAWS
WHOLE OR THE ROUND DOES NOT START** — a surface our side cannot hold is refused at the build, and every
former handback (a failed pipeline or cull, a cut past the device's limits,
a refused pass, a pass of ours that cannot draw the world it was handed) is
`Game.worldFailed`: a `console.error`, the menu, and a toast that the map
could not be drawn. **Since X3.7c no pass of ours latches a loss**: the
handover hands each its world WITH the install's failure (`setCasters`,
`setWorld`), and the pass tells it whatever it finds it cannot draw, in
whatever turn it finds it; a pipeline asked once for the session (the lamps'
proxies, the bake's mips) fails every world handed over after it, through
its settled promise.

- **`systems/BlockHandover.ts` decides which surfaces are TAKEN.** A
  surface is taken if it is block-merged OR the landform, at identity, never
  written after the build, on the default layer mask, and on a material that
  keeps a recipe. **The test is asked of the surface's RECORD, never of its
  mesh** (X3.7a), so it holds for a surface no mesh is made of: identity is
  the part's own transform, the blend is the material's (`blends`, what
  `needAlphaBlendingForMesh` answers for a mesh at full visibility with no
  vertex alpha, which is every world mesh), and rendering group 0 on the
  default layer mask was every world mesh by construction, the adapter
  setting neither. Its arrays are handed over before they are released
  (`BuildOptions.onSurface`, which answers whether ours draws it — `false`
  is a refusal), the one moment they can still be read, and read once more when the map is CUT
  (`WorldBlocks.finish`, from `installMap` after `WorldCulling.setMap`).
  `Game.handover` is always built. **A FIRE is taken for the fire draw**
  (`takeFire`, X4.4d: block-merged at identity, never `updatable`, casting
  nothing, with its normals and uvs) **and since X4.6e the glazing is taken
  too (`takeGlass`), so the rest is REFUSED**: one that casts (the
  layer that held a caster Babylon kept, for the shadows alone, was reached
  by no build and went at X4.4d), a palette surface or a fire that cannot be
  held, or a surface ours can hold in no way (a Babylon mesh until X6.1g) — thrown
  in DEV, so `npm run merge:hash` cannot pass a map that has one, at any
  foliage rung (`--foliage`), and the world's failure in production. **The
  landform is MARKED BY THE BUILD** (`WorldSurface.landform`, set where
  `MapBuilder` makes the floor, the rim and the road merge), never guessed
  from a name or a missing block, and the flag is on the RECORD only — never
  in `part.metadata`, which `merge:hash` fingerprints. **The map editor's
  build handed over nothing** (until X5.3c deleted it): its blocks were
  unmerged, and its terrain brush rewrote the floor's meshes in place, which
  a copy cut once could not follow.
- **`render/WorldBlocks.ts` draws one GROUP per cel recipe A LAYER** — the
  blocks' and the landform's, so the rim (which wears the pines' material)
  never shares a group, or the scatter's instanced parts, with a block —
  every instanced part of the group and then every surface of it end to end
  on one set of storage ARRAYS (an attribute a surface lacks but the variant
  reads is zeros, which is what Babylon's empty buffer read), one pipeline,
  one material, its geometry at group 2, and ONE plain `drawIndexed` over the
  group's range of the cull's indices, to a bound the CPU computes
  (`ClusterCull.corners`) — never an indirect draw (below) — beside at most ONE plain draw of its scatter at a bound the CPU
  computes (X3.5b, below).
  **The two layers are ONE cut, one cull, one cluster list and one index
  buffer**, drawn by ONE `FrameDraw` at `"beforeAlphaTest"` — the palette
  (since X3.6e), the blocks, the scatter, then
  the landform — so nothing of Babylon's comes between them and the blocks
  stay ahead of the landform.
- **The vertex stage PULLS its attributes** (`render/celVertex.ts`,
  `VertexProgram.pull` in `wgsl/assemble.ts`): no vertex buffer is bound;
  `main` decodes the INDEX (`render/scatterList.ts`) into a vertex and, for
  the scatter, an instance, then reads each attribute out of its array in
  group 2 at that vertex and builds `world` — identity, or the instance's
  transform out of the same group — into the private block the body reads
  `uniforms.world` from. An index with its top bit clear is a plain vertex
  (a block's or the landform's); one with it set names a survivor's ENTRY
  in the scatter's list and a corner of its cluster (below), and only a
  group that draws scatter wears the stage's SCATTER twin, which binds the
  list and the 16-bit source beside its arrays — eight storage buffers in a
  palette variant, the default limit. **The cut is held to what that can
  name**: a scatter whose records times `listStride`'s corners (384 at the
  shipped 128 triangles a cluster) pass 2^31, or whose list passes the
  device's storage limit, fails every recipe that draws scatter, and a part
  past 65,536 vertices its own recipe — never drawn wrapped
  (`scatterCut.ts`'s `listPast` and `sourcePast`) — and since X3.7b a failed
  recipe is the WORLD's failure (`WorldBlocks.onFailed`, `Game.worldFailed`),
  Babylon holding no mesh to draw it with.
- **A recipe's DEPTH BIAS is its pipeline's** (`CelRecipe.depthBias`, Babylon's
  `zOffsetUnits`, `PipelineState.depthBias`), asked for by `WorldBlocks` with
  the recipe — so the roads' `ROAD_DEPTH_UNITS` (-8) is drawn by our side as
  by Babylon's, and the roads are the first world materials it reaches.
  `plans/webgpu-ref/shaders.mjs` builds every biased (shape, bias) a page
  carries as well as every shape unbiased. **A biased group is DRAWN first
  in its layer** (`WorldBlocks.drawClusters`, `biasedFirst`): NEAR the eye
  the bias decides which surface wins and the order only what is shaded, so
  the floor under a road fails the depth test before it shades rather than
  being shaded and painted over — on Cinderhaven the floor drawn first cost
  the desktop's mean frame about half a millisecond at a road crossing
  (`BABYLON_EXIT.md` X3.5). **At a grazing FAR horizon the bias stops
  separating them and the ORDER decides**: a probe's face on Sarab drew 14
  texels of road at the horizon where Babylon's bake, floor first, had sand,
  and 0 in group order (X3.6c). So a probe's view draws in the order the
  groups were added (`biasedFirst` false), a bake being a build step where
  shading is not what is paid for; the main pass keeps biased-first and has
  the same far-horizon tie, which X3.5's bank accepted under its tolerance.
- **The map is cut into CLUSTERS once** (`render/clusters.ts`,
  `CONFIG.graphics.clusters`): runs of at most `triangles` triangles of one
  X1.4 piece, in the surface's own order, each carrying its block, its piece,
  its box, and how far the wind can move it. Never re-cut per frame. **The
  floor and the rim carry no piece** (they are no layout item), so each is cut
  as ONE span over the whole surface under `NO_PIECE`, an id no piece table
  holds and nothing reads; the roads keep their placements' pieces.
- **What draws is decided on the GPU, once a frame, from numbers alone**
  (`render/ClusterCull.ts`, `render/wgsl/clusterCull.ts`). A cluster is
  dropped only if its BLOCK's box (the cell `WorldCulling` filed it in) is
  past the reach, its SURFACE is under the size gate, or its box, grown by
  the most the wind can move its vertices this frame, lies wholly outside one
  of the view-projection's four side planes or the eye's own plane (a
  probe's view measures the reach to the SURFACE's sphere instead and drops
  the probe's own blocks — "The glazing and the reflection bake"). The
  reach and the size gate's scale are `WorldCulling`'s own
  (`WorldCulling.reachGate`), so a cluster is decided as a candidate would
  be, and the frustum only ever drops what the frustum hid. The cull reads no
  node. **The landform has NO reach, as it had none as a loose mesh**: every
  landform surface is handed one box from minus to plus near the largest
  `f32` (`WorldCulling.reachBoxOf`, `F32_MAX`, 3e38 — finite, since the shader may assume
  no infinity), so its clusters meet the size gate per surface (as `tooSmall`
  met the mesh) and the frustum, and never the fog. The sky is behind the
  landform ("The landform is deliberately loose", below).
- **The survivors are written NEAR-FIRST, and in one order.** A scan, never
  an atomic append: by band (`nearBands`, nearest first), then by cluster.
  The same eye draws the same triangles in the same order, so an equal-depth
  tie is settled the same way every time. The band is the SURFACE's (the
  distance to its sphere's centre, which is what Babylon sorted a mesh by),
  never the cluster's: banded per cluster, two coplanar runs of one surface
  would trade places as the eye crossed a band's edge, and a flush trim would
  flicker in and out of the wall under it. The
  order is chosen while the list is written, never sorted, so a later
  depth-ordered draw can let the GPU skip hidden pixels.
- **The cull is RECORDED into the host's encoder, never submitted on its
  own.** As the main pass begins (`Renderer.onFrame`) every `FramePrepare`
  is handed `FrameHost.prepareEncoder()`, which the host answers with the
  frame's ONE encoder (`render/FrameSubmit.ts` since `BABYLON_EXIT.md` X5.4g;
  Babylon's upload encoder, item 9, which it finished and submitted FIRST,
  ahead of the render encoder the draws were recorded into, until then). So
  the cull reaches the GPU before the draws that read it, and it is inside the
  frame's GPU timer (`?gpu`, `gpu.frame`, whose stamps bracket that same
  encoder; `docs/profiling.md`). The encoder is read at the call and never
  kept: Babylon's mid-frame flush replaced it, and whichever is current is submitted before
  the draws recorded after it. X3.3b submitted a command buffer of its own,
  which the queue ran ahead of the frame's but which no `gpu.frame` saw.
  Under `?gpu` each cull's pass also carries timestamp writes on the frames
  the `Renderer`'s `PassTimer` times (`FramePrepare`'s `timing`), which is
  `gpu.cull` — measured at 27-66 µs a frame on the desktop
  (`docs/profiling.md`); a new compute pass of ours begins with
  `timing.pass(...)` or no counter names it.
- **Its three compute pipelines are the one place our renderer takes an
  `"auto"` layout**: one hand-written module, each pass binding exactly what
  its entry point reads from its own pipeline's layout, and nothing shared
  between them, so the reason the cache's layouts are explicit does not
  arise. They are `PipelineCache`'s (`compute`), keyed on their code, so
  they compile once a SESSION rather than once a map.
- **What our side draws is NO candidate, because it is no mesh** (X3.7b;
  until then `WorldCulling.setTaken` kept a taken mesh out of the list).
  **The cull's cells are grown from the RECORDS** — every record filed
  under a block, mesh or none — and `reachBoxOf` answers a surface of ours
  by its BLOCK (its record's `metadata.block`): that block's cell, or, for
  the landform (no block), the box of no reach. A key no cell was grown for
  answers null and is REFUSED — the build's contract broken, as `setMap`'s
  two reasons are: `BlockHandover.install` fails the world on it
  (`Game.worldFailed`), never an uncaught throw. The glow's mask, which reads the main pass's active meshes,
  keeps only what glows; the palette, which glows, is drawn into the mask by
  our side through the main view (X3.6d, X3.6e; "The palette, ours").
- **The world's FIRES are handed to the fire draw at the install, in BIRTH
  order** (`BlockHandover.handFires`, X4.4d) — the order Babylon made
  their meshes in while it made any, which was its candidate order, so its active list's,
  its opaque sort's tie-break and the glow mask's order — each with its
  record's block and sphere, and a block no cell was grown for fails the
  world as a surface's does. A fire is drawn while its block's cell is
  OFFERED (`WorldCulling.offersBlock`, snapshotted where the candidate list
  is built, so exactly when its mesh was a candidate) and in no bake.
- **The building card waits for every pipeline of ours, the cull's
  included**, so no frame of the round draws with one still compiling — and
  since Babylon no longer draws the blocks in the main pass, a group of ours
  still compiling is a HOLE rather than a hitch. The wait is the pipeline
  pipeline warm-up (`core/PipelineWarmup.ts`, `docs/states.md`): it
  reads `PipelineCache`'s compile counts (`CompileProgress`) and waits until
  nothing of ours is compiling, under `oursCapMs`, a backstop rather than a
  budget, and draws nothing for it (no vantage since X5.4c). **Our pipelines are not compiled by DRAWING**, as
  Babylon's were: our renderer states every field of one itself and asks for
  it as the map is built, so the warm-up only has to wait. A group whose
  pipeline fails FAILS THE INSTALL UNDER THE CARD, in the turn ITS compile
  settles (`WorldBlocks`'s `onFailed`, which `BlockHandover` answers with
  `Game.worldFailed`), never held for the map's other compiles; a cull that
  fails does the same. Until X3.7b each went back to Babylon, which compiled
  it at a vantage like any other mesh.
- **`plans/webgpu-ref/census.mjs`** counts it: the main pass's draws fall
  from one a surface to one a recipe (`--fall` against the switch while
  there was one; `--out` and `--against` against a BEFORE taken in a
  worktree of an earlier commit, now there is not).

**The SCATTER is drawn by our side as INSTANCES** (`BABYLON_EXIT.md` X3.4b).
Each scatter kind is built as 16 variants a build and every placement wears
one (`world/scatterVariants.ts`, `docs/world.md`). So a worn variant is a SET:
its parts, merged through the block merge's palette so each is drawn with the
material its blocks are, and the world matrix of every placement wearing it.
The build hands the sets over once (`BuildOptions.onScatter`), and
`BlockHandover` adds each part to its recipe's group in `WorldBlocks`.

- **Its colour buffer is baked ONCE PER KIND**, the variant standing alone on
  level, open ground: the user's call over a per-instance bake. A prop no
  longer darkens against the wall beside it or carries the grime of the
  street under it; the bank judged that small (a mean of 0.04-0.22/255 on
  Greyfen against the variants alone). The fallback, if a frame ever says
  otherwise, is a per-kind bake plus a term or two per INSTANCE, never a
  per-instance bake (`BABYLON_EXIT.md` X3.4).
- **The scatter is drawn ONCE** (since X3.7b: until then Babylon's merged
  copy stayed in its block meshes for any pass handed back). It stays
  MERGED into the blocks' ARRAYS, built from the same variants, because
  their spheres, their cells' boxes and a probe's region key read it
  (un-merging it moves them, a picture change of its own). Every pass of
  ours cuts the scatter's pieces (its regions) out of every block of a
  group that draws them as instances (`clusters.ts`'s `withoutPieces`)
  before the block is uploaded, and **a DEV build checks the trade is one
  for one**: the indices cut out of a group equal its instanced parts'
  indices times their sets' instances, or something is drawn twice or not
  at all. A recipe with no surface of ours draws none of its instanced
  parts — which no shipped map has.
- **A group is ours WHOLE or the world fails.** It has ONE pipeline, which
  draws its blocks and its scatter alike (the pulled stage, above). If it
  fails, the group draws nothing and every surface of it is handed to
  `onFailed` — and so is a group whose instanced part lacks an array its
  variant reads (`WorldBlocks.addInstanced`), which until X3.5b was skipped
  while its pieces were still cut, a hole.
- **The instances are culled on the GPU the way the clusters are, over
  their clusters** (`render/InstanceCull.ts`,
  `render/wgsl/instanceCull.ts`; the fold, X3.5b), recorded into the same
  encoder. Each instance's sphere is tested against the reach, the size gate
  and the five planes, grown by the most its set can sway, and its band is
  the sphere's — what `?cullcheck` reads. Each instanced part is cut into
  clusters in its set's own frame as a block is (`clusters.ts`), and a
  RECORD is one cluster of one instance: kept when its instance is and its
  box, moved by the instance's matrix and grown by its own sway, is not
  wholly outside a plane — so a big tree half in view draws half. The kept
  records are scanned near-first into their group's own run of ONE LIST, by
  a scan and never an atomic append, each a 16-byte ENTRY (instance, first
  source index, count, part), and each group's scatter is one non-indexed
  plain `draw` of `listStride` corners a survivor, up to a BOUND the CPU
  computes (below; a cluster's most, so a short cluster ends in triangles
  of no area): the vertex stage reads the entry
  and the part's 16-bit SOURCE index itself, the part's first vertex on the
  entry. **The cull writes no index, and that is the phone's price rather
  than a tidiness**: it EXPANDED every survivor into an index stream until
  2026-10-23, 2-4 M indices a frame on the forest maps at the phone's
  settings, which the phone paid at about 0.25-0.3 ms a million, and the
  stream was sized for every record surviving — 124 MB on Greyfen and 92%
  of a default storage binding. The list took 55-70% off the phone's cull
  and about half of that went back to the vertex stage's lost reuse of a
  shared corner, which the desktop pays at 1-3% of its frame
  (`BABYLON_EXIT.md` X3.5b). **The last pass runs a thread a SURVIVOR**:
  each workgroup of the record pass appends its survivors to a work list in
  one atomic — an append that orders nothing, since the scan has already
  placed every entry — and the last pass is dispatched DIRECT, a thread a
  record at 64 a workgroup (1,310 workgroups on Greyfen), each thread past
  the work list's length returning at once. Launched at a workgroup a
  RECORD it was 83,846 workgroups on Greyfen whatever survived, and the cull
  cost the phone 1.1-1.4 ms of a 16-22 ms frame. It was dispatched INDIRECT
  at the list's length until 2026-10-24; it is direct because, the list now
  being cleared, a dropped dispatch would blank the scatter (below). **The size
  gate is per INSTANCE**, where Babylon's was per block surface, so a scrap
  of litter under 3 px drops where its block never would — kept at X3.5b on
  purpose, because the fold was to move no pixel against X3.5's picture and
  a gate per surface would have.
- **A tree may be drawn in three LEVELS, picked by its size on screen**
  (`CONFIG.graphics.culling.levels`, which names the kinds, each with sizes of
  its own: the ash, the jungle palm, the date palm, the maple and the pine). A coarser level is more instanced parts of the
  SAME set, each cluster naming its level (`refs.z`), so it adds no draw, no
  instance and no pipeline. `levelShares` in the cull picks, once an instance, off the sphere's
  projected diameter in CSS pixels, so a sight going up brings the leaf back.
  Four rules hold it:
  - **The change is a dissolve by TRIANGLE, in the vertex stage**
    (`entryDrops`), never a `discard`: the pipeline is the blocks' too, and a
    discard in it would cost every wall its early depth test. The coarser
    level comes in whole before the finer leaves, so a crown never thins.
  - **The levels are the MAIN pass's alone.** A shadow map, a lamp's face and a
    probe draw the near level whole, so a shadow never changes with where the
    eye is. A coarse part's wood must therefore stand no thinner than the near
    one that casts for it, or it is blotched by that one's shade.
  - **`InstanceCull.bound` counts by level too**, its size widened past the
    GPU's; one that counted short would drop trees without a word.
  - **The blocks hold the near level only**, so the DEV check that what is cut
    out equals what is drawn leaves the coarse parts out.

  Harrowmead, two flags, at a tablet's pixels: the scatter's corners fell from
  6.4-6.6 M to 3.0-3.3 M a frame with Trees on `low` and from 11.2-11.7 M to
  3.4 M on `high`; a desktop's `gpu.frame` fell about 9% and about 20%, on
  readings that spread as wide as the first. **Greyfen's palms gained no GPU
  time a desktop can measure**: 1.8-2.5 M to 1.5-2.0 M on `low`, 2.9-3.9 M to
  1.8-2.2 M on `high`, and a `gpu.frame` level within its spread — while a
  Googlebook on `high` went from 30-40 fps to 40-55 (`FINDINGS.md` 83). The palm is
  where two more rules came from. A coarser drawing must keep the near one's
  UNBROKEN shape: fewer leaflets on a frond are loose lozenges, so the far
  frond is one toothed blade. And a big triangle that moves between two levels
  is seen dissolving, so the palm's middle level keeps the near bole whole, and the maple's does.
  **Kurenai's maples**: 4.3-10.6 M to 1.3-3.3 M at four flags on `high`, and
  3.6-4.6 M to 2.1-2.2 M at two on `low`. **The pine** was redrawn in sprays as
  its levels were made, and they pay for most of it: a stand of 48 on Harrowmead
  is 0.55 M corners with the old tree, 4.4 M with the new one drawn whole and
  0.86 M as it ships. **Sarab's date palm** was redrawn with its levels too: ~8.0 k
  vertices near, ~5.0 k in the middle and ~1.6 k far on `high`, where the tree of
  planks it replaced was ~0.6 k at any distance.
- **Snow lies on a leaf's UPPER side only** (`celSurface.ts`, `CEL_LEAF`): a
  patch of leaf has one normal for both its sides, so the sheet's own facing is
  asked, or a snowed crown is white from under it.
- **A draw a group, not a draw a variant a material.** X3.4b drew one
  `drawIndexedIndirect` per part of a set, because WebGPU has no
  multi-draw-indirect: Greyfen's main pass was our 9 draws and 151
  instanced, most of them empty. Folded, each group with scatter draws its
  whole run of the list with ONE draw — indirect at the prefix's count
  until 2026-10-24, plain at the CPU's bound since (below). **It is still a
  SECOND draw beside the group's plain one**: the blocks' draw runs over a
  range the cull zeroes past its survivors, and the scatter's cannot — a
  range that held every record is the whole forest as corners of no area
  every frame, 32 M on Greyfen — so it runs only to its bound. Our draws a
  vantage fell 161 to 17 on Greyfen and 212 to 14 on Harrowmead, and the
  desktop's fights got 5-13% faster. **The list is sized for every record
  surviving and CLEARED ahead of each dispatch**, 16 bytes a record (1.3 MB
  on Greyfen, cleared whole); a list past the device's limits fails the
  scatter's groups, and since X3.7b the world with them.
- **Two URL switches A/B all of this on a device nobody here owns**, in a
  shipped build (`core/urlOverrides.ts`), and a capture names whichever was
  set in `graphics.forced`. `?nocull` keeps both culls' every cluster and
  instance: no frustum, no reach, no size gate. `?nofrustum` turns off the
  five planes only (`ClusterCull.ts`'s `openTests`). So a picture that is
  wrong by default and right under `?nocull` is a cull's DECISION.
  Diagnostics, never settings. **The third, `?babylonworld`** — Babylon's
  world whole, so a picture still wrong under `?nocull` and right under it
  was our DRAW — **went with Babylon's world meshes at X3.7b**: the last
  build that has it is tagged `exit-babylonworld`, one deploy away for a
  device A/B.
- **`?cullcheck` says WHICH decision, on the device** (`render/CullCheck.ts`).
  About once a second each cull copies out the uniform block the GPU read and
  every verdict it made, and the CPU replays the WGSL test over the same
  tables against those exact bytes; a PROBE re-runs the test on the GPU over
  the cull's own buffers with its inputs READ each way they have been
  declared — the uniform as a struct or as words, the records with a `vec3f`
  beside a scalar or as whole `vec4`s — one bit a form and one `decide` for
  all four, and ECHOES what it read (`wgsl/cullProbe.ts`); the record table
  is copied back too. The panel (`ui/CullCheckPanel.ts`) leads each cull
  with a `SEND` line short enough to read down a phone, then prints: what the
  GPU and the CPU kept, every disagreement either way (those
  within float error of a threshold apart, as marginal), what the CPU dropped
  by test and by plane, how many verdicts each probe form got wrong, whether
  the uniform block read back as written, how far the five planes pass from
  the eye (0 for a perspective frustum), and the first cluster or instance
  the GPU dropped against the CPU, with its numbers — and which of three
  things differs from the CPU: the BYTES the GPU holds (`data`), the numbers
  the shader reads out of the right bytes (`reads`, the old way then the
  new), or what it computes from the right numbers (`values`, each plane at
  the far corner). `why` is the probe's own new/new verdict on what the cull
  dropped against the CPU, so `why kept` is the cull shader disagreeing with
  an identical read. A desktop reads zero everywhere.
- **NOTHING OF THE STATIC WORLD IS DRAWN OR DISPATCHED INDIRECT** — the
  blocks since 2026-10-18, and the scatter's draws and the instance cull's
  last pass since 2026-10-24 (below). **The blocks:** the cull writes each group's
  survivors near-first at the front of its range, as ever, into a buffer
  CLEARED ahead of the scatter every frame (`encoder.clearBuffer`), so the
  rest of the range is index 0 three times over — a triangle of no area —
  and each group is ONE `drawIndexed` over its range, to a BOUND the CPU
  computes with the dispatch (`ClusterCull.corners`, below). A group whose cut kept no index (all of its surfaces were
  scatter, cut out and drawn as instances) issues no draw. The price was
  bandwidth — every index of the cut cleared and read every frame, survivors or
  not — until the draw was bounded; the clear stops at the bound too. The
  indirect arguments, and the prefix's writing of them, are gone.
  - **The bound replays `visible` over RUNS**, up to 16 consecutive clusters of one
    surface (a house or two; 1,709 on Sarab, 24 us a dispatch on a desktop), each
    test widened past float error, so it is never short of a survivor: **a test in
    `visible` that KEEPS more owes `ClusterCull.bound` the same**, or walls vanish
    without a word. It serves every view: the main pass, the glow, the shadow
    maps, the lamps and the probes.
  - Checked by reading each dispatch's verdicts back off the GPU: 270 random eyes
    on three maps and every shadow and lamp dispatch of ten views, none short, and
    ten frozen frames byte-identical under it and without. Mean corners read, in
    triangles: Sarab 3.0 M to 0.56, Coldharbour 1.70 to 0.41, Kurenai 1.46 to 0.35.
    `?wholelist` draws the whole range, for an A/B.
  - **On a Googlebook it doubles the frame rate** (2027-01-01, `?bench=sarab&gpu`, render
    scale 0.5): 59 / 58 / 46 fps over the vantages, the path and the fight at 12.5 / 12.7 /
    18.4 ms of `gpu.frame`, where the build before read 33 / 27 / 30 at 18.8 / 20.9 / 27.5.
    `?wholelist` that day read 20 / 16 / 19, on a GPU that had slowed: quote the former.
  - **What a far building is made of is not worth dropping once the list is bounded.**
    Tried the day before and taken out: the separate solids of Sarab's 490 adobe houses
    found at the cut, and those under 1.5 px culled. 15-18% of the triangles in view went,
    and the same runs read 2-4% of `gpu.frame`, inside their noise.
- **Why: an Intel Xe-LPG (a laptop's Chrome, 2026-10-17/18) dropped single
  indirect draws at random.** Kurenai's structures flickered out standing
  still, in bursts, on two or three loads of four, showing what was behind
  them — never its trees. Every switch that "cured" it once was luck
  (`?cullcheck`, `?cullflags`); taken four loads at a time:
  `?cullsplit=submits`, `?cullcopy` (the draws reading a copy of what the
  compute wrote) and `?nocull` all flickered and `?babylonworld` did not, so
  it was our DRAW and no cull's decision. `?drawcheck` read level while it
  flickered: every frame handed the GPU all twelve block draws. Drawn with
  `drawIndexed` at counts the CPU knew — over a static copy of the indices,
  or over the cull's own buffer — it never flickered; drawn indirect it
  flickered with arguments written once (`?cullonce`), with arguments the CPU
  wrote once and the empty groups not drawn, over a static index buffer as a
  tree's is, and with the trees drawn first. Split eight ways, the pieces
  dropped out INDEPENDENTLY. So the loss is in the indirect draw itself —
  the driver, or Chrome's validation of it; the page cannot tell which — and
  Babylon never met it because Babylon never drew indirect. (Intel lists
  indirect-draw hangs on Iris Xe-class iGPUs; this is not that, but it is
  the same path.)
- **Then the scatter went too (2026-10-24), and since then nothing of it
  is indirect: it is drawn plain at a BOUND the CPU computes, and `expand`
  is dispatched direct.** On the same laptop, on the deployed X3.6e, the
  trees and scatter props flickered — not under `?babylonworld`, still
  under `?nocull`, so our path and no cull's decision. **EVERY tree and
  prop vanished at the same time**, all kinds together, never a single tree
  and never one kind alone. That first read as the one indirect DISPATCH
  serving the whole scatter (`expand`) rather than a group's draw, and the
  fix took both indirect calls out; **the laptop's A/B (2026-10-24, on the
  deployed 071a95e, four loads each) DISPROVED it**: the default (nothing
  indirect) never flickered; the path before exactly — the list never
  cleared, `expand` dispatched and every range drawn indirect — FLICKERED;
  the plain draw with `expand` alone dispatched indirect never flickered.
  **So it was the scatter's indirect DRAWS**, and the indirect dispatch was
  not seen to drop there. Read as the evidence goes and no further: every
  tree going together says that driver drops the indirect draws of a whole
  pass or frame together, not one draw at random as the blocks' symptom
  read on 2026-10-18. Since the blocks flickered with arguments the CPU
  wrote, an indirect draw at a CPU count was no fix either way: **the draw
  is a direct `draw()`**, `draw(bound * listStride, 1, SCATTER_CORNERS +
  base * listStride, 0)` a range (`InstanceCull.drawRange`; `+`, never a JS `|`,
  which is signed).
  - **The BOUND is never short.** A plain draw cannot cover what survives
    with triangles of no area as the blocks' does — the whole range is the
    whole forest every frame — so it runs to an upper bound on each range's
    survivors, computed per dispatch. The CPU replays the instance test
    (`visible`) off the very uniform words the GPU reads, so `?nocull` and
    `?nofrustum` are followed for free, each test WIDENED past float error
    (the reach 1 cm, the size gate 1e-4, each plane 0.1 m past the GPU's
    slack) and a probe's own blocks never left out; then it adds every
    record in the view's pass of each kept instance, off a table of RUNS
    built at the cut (a set's instances share their clusters). The GPU's
    cluster-box test only drops more, so its count is never above the
    bound. 729-2,995 instances a map, a loop of tens of microseconds; no
    readback, so no frame late and no pop on a camera cut. **`visible` is
    the source of truth and `InstanceCull.bound` its mirror**: a test there
    that keeps MORE (a sway term, a slack, a looser gate) owes the bound
    the same widening, or a survivor falls past the draw and trees vanish
    without a word.
  - **Past the count, NOTHING is drawn.** The list is CLEARED ahead of each
    dispatch, so the slots between the GPU's count and the bound are zero
    entries, and a zero entry's corner is put outside the clip volume and
    returned before an attribute is read (`celVertex.ts`'s decode, shared
    by the cel stage, `celDepth` and `lampDepth`) — one read of the list a
    corner. A real entry never takes that branch, so the guard moves no
    pixel. A range whose bound is 0 is neither bound nor drawn.
  - **`expand` is dispatched DIRECT anyway**, though the laptop's A/B
    cleared its indirect dispatch: the rule stays ONE rule — nothing of the
    static world drawn OR dispatched indirect — which is less code (no
    dispatch arguments for `prefix` to write) and cost nothing measurable
    (`gpu.cull` fell about a third on the desktop with the direct dispatch,
    `BABYLON_EXIT.md` X3.5b). Over a cleared list a dropped dispatch would
    blank every tree for a frame. The blocks' cull never had one.
  - **Every pass that draws scatter goes through the one draw** — the main
    pass, the probes' faces, both cascades, the foliage's and the
    lightning's maps and the lamps' static faces — and each caller draws a
    dispatch's survivors before it records the view's next, so the bound a
    draw reads is its own dispatch's.
  - **Its price is the tail**: `bound - count` survivors' runs of
    `listStride` corners that each cost a read and a compare (the bound at
    most 1.20 times the GPU's count in the main pass, on seven maps), plus
    the clear and the bound's CPU loop a dispatch (`BABYLON_EXIT.md`
    X3.5b's landed list has the numbers).

  The SECTIONS OF GRASS that flicker on the same laptop are older than our
  renderer and draw nothing indirect: `FINDINGS.md` 62.
- **The hunt's switches are GONE**, taken out once the laptop stopped
  flickering and the phone drew right on the plain draw (2026-10-18):
  `?cullquiet`, `?cullflags`, `?cullsplit`, `?cullcopy`, `?cullonce`,
  `?drawcheck`, `?directdraw`, `?indirectcpu`, `?skipempty` and
  `?scatterfirst` all stand in the history at 4459cd5, for a device that
  needs the question asked again. `?cullcheck`, `?nocull` and `?nofrustum`
  stay (`?babylonworld` stayed until X3.7b, and is at the tag
  `exit-babylonworld`). `?scatterlist` (X3.5b), an A/B of the same picture
  by another draw, is gone too: the list it drew is the only draw now.
  `?scatterindirect` and `?scatterindirect=dispatch`, the scatter's A/B
  (2026-10-24), went the same way once the laptop had answered, and with
  them the indirect arguments `prefix` wrote for a range's draw and for
  `expand`'s dispatch, which only those arms read; the arms stand in the
  history at 071a95e.
- **A cull reads its tables as WHOLE `vec4`s and its uniform block as
  WORDS** (`clusterCull.ts`'s `CULL_DECLARATIONS`, `instanceCull.ts`'s
  `INSTANCE_DECLARATIONS`): no `vec3f` beside a scalar and no scalar
  member anywhere a test reads, a float taken out of a `u32` lane by
  `bitcast` and never the other way (a small integer's bits are a denormal,
  which a GPU may flush). The plane test is unrolled, the far corner found
  by `abs`. On an Adreno 7xx (2026-10-15/16) Kurenai's structures dropped
  by heading and `?nofrustum` cured them; the first `?cullcheck` reading
  had every form of the plane test wrong on the same 900 clusters with the
  uniform as written, so the FORM of the arithmetic was not the cause and
  its INPUTS were. Whether the read was is the probe's next answer; until a
  device gives it, this is how a cull here declares what it reads.

**The world's directional SHADOW MAPS are drawn by our side too, into
textures it OWNS** (`BABYLON_EXIT.md` X3.6a): the far and near cascades, the
foliage's front-face map and the lightning's. `render/WorldShadows.ts` owns
the four textures, `render/WorldDepth.ts` draws the casters into them, and
`ShadowSystem` still decides everything about WHERE a map stands and WHEN it
is redrawn — the lights, the snap, the hold, the strike — and hands the
light's matrix over.

- **The maps are ours WHOLE in every state.** `BlockHandover` sees every
  surface the build makes and asks of each whether Babylon's generator
  would have drawn it — not `noShadowCaster`, not blended — and, if so,
  holds it: a surface the main pass takes casts from its own group, the
  emissive palette from its PALETTE group (held with its slots since X3.6c,
  ours in the main pass too since X3.6e) — and a caster Babylon kept for its
  main pass was held for the shadow maps alone in a HELD layer until X4.4d,
  which deleted it: no build reached it (the one surface Babylon kept then was
  the glazing, which casts nothing, and a fire that casts is refused). What is
  marked `shadowOnly` is held for them alone, in the SHADE group: an ash's
  and a maple's clumps and a bamboo's branches, whose leaf casts nothing. The casters are handed to `WorldShadows`
  (`setCasters`) at every install; a caster it cannot hold — not block
  merged, not at identity, `updatable` — is REFUSED (since X3.7b: until then
  it left the whole map's shadows to the generators). The map editor's build's
  were the generators' until X5.3c, and the generators went at X5.3d: until
  the first map hands ours its casters (the boot, the menu) every map is the
  lit 1x1, drawn by nobody, and ours keeps them from then on. Half a map drawn
  by each side would be the order of two renderers deciding one depth test,
  and a caster drawn by neither a hole.
- **Casters that cannot be drawn are the world's failure** (X3.7b, X3.7c):
  the handover hands `WorldShadows` the casters WITH the install's failure
  (`setCasters(depth, failed)`), and a casters' build that fails is never
  drawn and tells it — until X3.7b it lost the maps to the generators for the
  rest of the map, and until X3.7c through a `lose` and a listener. `Game`
  tears the round down after the task in hand, because a failure can land
  INSIDE a render whose unsubmitted commands still hold the textures the
  map's teardown destroys (`WorldShadows.setSize` destroys at once — and a
  texture of ours is made afresh whatever its size, as it was while Babylon's
  wrapped view of it, let go with it, destroyed it too, until X5.4h).
- **Our frame binds the texture itself** (`OwnTexture`, through
  `ShadowBindings.fillFrameTextures`). Babylon's readers sampled a WRAPPED view
  until `BABYLON_EXIT.md` X5.4h (`WebGPUEngine.wrapWebGPUTexture`, re-pointed
  at itself so it had a view, nearest and clamped as the generator's map was),
  which went with Babylon's engine: the cel materials that held it neither drew
  nor compiled by then. **The format is `r16float`, where Babylon's was `rgba16float`**
  with the depth in red and 1 in the other three, which no reader reads
  (`textureGather` of channel 0, the volumetrics' `.x`): the same numbers in
  a quarter of the memory. **The casters are held on EVERY rung, `off`
  included** (X3.7b; until then a rung with every map off held none, and
  turning the shadows on mid-map drew on the generators until the next map):
  a rung raised mid-map re-makes our textures and draws ours. The depth attachments are `depth32float`, one a
  SIZE in use, shared by the maps that size, which draw one after another.
- **What is written is Babylon's number**: the clip z of the light's
  orthographic projection under the half-z range (`celDepth.ts`; Babylon's
  `vDepthMetricSM` with `depthValuesSM` (0, 1), no bias, no depth clamp), from
  a matrix built by `getTransformMatrix`'s own helpers in its own order
  (`ShadowSystem.lightTransform`), drawn upside down as every render target
  is (`SHADOW_TARGETS.flipY`). **No caster SWAYS in a shadow map** — Babylon's
  depth pass never ran the cel vertex body — so the depth stage reads only a
  position, and the culls are told no sway. **Faces by the generator's rule**:
  the back faces for the three that forced them, whatever a mesh's
  orientation, the front for the foliage's.
- **Each map is a SECOND VIEW of the main pass's culls** (`ClusterCull` and
  `InstanceCull` handed the main pass's, so the tables are uploaded once):
  the light's view-projection, no reach and no size gate (Babylon culled
  nothing off a render list but the window, and an orthographic light's
  frustum is exact for that), and a PASS MASK — each cluster's record
  carries the passes it is drawn in (`PASS_CASTS`, and `PASS_SOLID` for a
  translucent solid), which the main pass's cull, handed 0, never tests. One
  view serves all four maps in one submit: each dispatch's inputs go to a
  staging SLOT of their own and are copied into the uniform block in the
  encoder (`CullUniform`), because a `writeBuffer` lands before the whole
  submit, and each map's draws read the indices its own dispatch wrote just
  before them.
- **A map is drawn only when ASKED**, on the next frame our renderer
  prepares, into the frame's encoder ahead of every pass recorded after it
  (`FramePrepare`) — so a probe or the main pass that frame samples the map
  drawn for it. A texture is born cleared to LIT by a submit of its own, and
  cleared again when the casters go. **`ShadowSystem.ready` is what a reader
  that keeps the answer waits on**: the probes' bake gate asks it beside
  `gi.converged`, since ours draws a frame or more after the install, once
  its pipelines are built.
- **Measured against the generators** (X3.6a, a scratch readback of both
  sides' maps at each map's menu vantage in one page): every map ours, every
  caster held, and the maps equal to the texel but for 0.0000-0.02% of
  texels — Greyfen worst, its scatter's instances moved by their matrices
  on the GPU where Babylon's merged copy was moved on the CPU. And the
  memory: 40 MiB of textures on the `high` rung where the generators held
  about 120, against 10-28 MiB for the culls' second view.
- **Not timed on our side**: the shadow maps' culls are not in `gpu.cull`,
  and `shadowPass` (`FrameProfile`) bracketed only Babylon's generators —
  none in a round since X3.6a (the bodies' since X4.1c), none anywhere since
  X5.3d, so nothing opens it.

**The lamps' ATLAS is drawn by our side too, into a texture it owns**
(`BABYLON_EXIT.md` X3.6b): every pass of it, static and dynamic.
`render/LampAtlas.ts` owns the texture and records the frame's passes,
`render/lampDepth.ts` is the program, and `LocalShadows` still decides
everything — which lights cast, which tiles each holds, which faces bake on
which frame, what is published to the slots — and hands the frame's work
over once a frame (`AtlasWork`, `LampAtlas.queue`).

- **It is ours WITH the world's maps.** `BlockHandover` holds the same
  casters for both and hands them to `WorldShadows` and `LampAtlas` together
  (`setCasters`), at slots of the culls apart — the world's four first, then
  `staticFacesPerFrame` for the atlas — on every rung (the map editor's
  build left the atlas to `LocalShadows`' render target until X5.3c, which
  went at X5.3d with the generators: before the first map hands ours its
  casters there is no atlas, its readers bound to the lit 1x1), and casters
  the atlas cannot draw — their build failed, or its proxies' pipeline,
  asked ONCE for the session, so every world handed over after it fails on
  it — fail the world through the failure handed over with them
  (`setCasters(depth, slot, failed)`), torn down after the task in hand for
  the maps' reason. `LocalShadows.setWorld` reads whether ours holds it,
  after the install, as `ShadowSystem.setCasters` does.
- **The atlas's casters are its own pass, `PASS_LAMPS`**: every surface not
  `noShadowCaster`, BLENDED OR NOT, because `LocalShadows`' bake drew its
  visuals whatever their material — where the world's maps skip a blended
  one. On every shipped map the two sets are the same surfaces.
- **The texture must be one side's whole, so every pass moved, not only the
  static faces.** A static tile and a dynamic one share the texture and the
  shader binds one atlas (16 of 16 textures), so the proxies a moving light
  and the bodies are drawn as moved with the bakes: one instanced unit box
  (the kit's `createBox`, Babylon's `CreateBox` number for number, unrolled
  into 36 corners), its matrix and tile an instance's, one draw for every
  dynamic tile — whose boxes are `core/proxyBoxes.ts`' as the moon's are, a
  hull's off its own fields since X4.1c.
- **A frame's passes keep Babylon's order**: every tile flagged CLEARED first
  — a copy of a tile of the far value (`copyBufferToTexture`), where Babylon
  drew a clear sheet in a pass of its own — then a pass a static face, each
  after its own culls, then one pass for every dynamic tile. **Nothing else
  is ever cleared**: the colour is LOADED by every pass, because a static
  tile survives every frame that does not bake it; the depth attachment is
  cleared by every pass and stored by none, because no tile is drawn by two.
  A new texture is born holding the far value, by a submit of its own.
- **A static face is a VIEW of the world's casters**, culled for the face as
  a directional map is for its light (`WorldDepth.cull`, then `draw` into
  the pass the atlas opens): the face's own perspective as a view-projection
  (`faceInputs`) — the clip position the vertex stage computes before it is
  offset into the tile, so its side planes are the face's frustum — the
  light as the eye, and the light's RANGE as the reach: a caster wholly past
  it stores a distance over 1, which shadows nothing, since the lookup is
  only asked inside the range. Babylon's bake picked whole meshes by the
  same tests on their bounds and let the fragment stage cut them to the
  face; the cull keeps the clusters the face can see, which draws the same
  texels wherever a receiver can READ them. **Past the range the two
  disagree, and that is not a difference**: Babylon tested a MESH against
  the range and the cull tests a cluster's BLOCK, so either side may store
  a distance over 1 where the other kept the far value — and every value
  from 1 up reads "lit" alike, the lookup being asked only inside the
  range. An oracle comparing the two clamps both at 1 first. The tile is a
  uniform a face slot holds (a 256-byte offset of one buffer a slot),
  written once a frame.
- **What is written is Babylon's number**: the radial distance over the
  range, from the casters' BACK faces (its material culled the front), the
  fragment discarded outside the face's frustum — `localShadowDepth`'s
  arithmetic, in the pulled form, the vertex decoded as the cel stage
  decodes it (`pulledWorld`). No caster sways, as before.
- **Published once QUEUED, on our side as on Babylon's.** `LocalShadows`
  counts a static layer live the frame its last face is queued, because the
  work is drawn before the main pass reads the slots; ours is recorded in
  the prepare encoder, which the host submits ahead of every pass of its
  own, so the promise holds. **Work our renderer never recorded** — a frame
  that prepared nothing — is `LampAtlas.owed` at the next `update`, and
  every light gives its tiles back rather than publish one nobody drew.
  `LampAtlas.ready` (the proxies' pipeline and the casters built) stands
  where Babylon's compiled-effect check stood: until it holds, no light is
  shadowed.

**The bodies' map is drawn by our side too, into a texture it owns**
(`BABYLON_EXIT.md` X4.1c): `render/BodyShadowMap.ts` owns the texture and
draws it, `render/bodyDepth.ts` is the program, and `BodyShadows` still
decides everything — where the window stands, the light's matrix
(`lightTransformToRef`, the one copy the world's maps read too), which bodies
cast and as what — and hands the frame's proxies over (`BodyShadowMap.draw`).

- **It is ours in EVERY state, and there is no generator behind it.** It
  needs nothing of the handover — its casters are proxies, never the world.
  Every state PREPARES frames of ours: `Renderer.begin` runs the prepares on
  every frame with a draw of ours active (X5.1a counted them on 120 of 120
  frames of the map editor's build, the one state then in doubt, gone since
  X5.3c). So the map is drawn and cleared the same way in every state — an
  ask on the next frame prepared, an owed clear on that same next frame, the
  last round's bodies gone the frame after the first empty ask — and the
  clear-at-once branch (`BodyShadowMap`'s `clearNow`, on a second ask with no
  frame prepared between) is unreachable: a guard for a state whose frames
  ours prepares nothing in, which no state measured is. A pipeline it cannot
  build (asked ONCE, for the session) is the round's failure: `Game` hands
  the map each round's `worldFailed` at the install (`setFailure`), and every
  round after a failed build fails on it, rather than playing with no body
  map.
- **What is written is Babylon's number**, through the directional depth
  program's own bodies (`celDepth.ts`'s): the clip z of the light's
  orthographic projection under the half-z range, from each instance's matrix
  as Babylon laid it out — the proxy's own world was the identity, so a thin
  instance's product was its matrix exactly — over the kit's unit box
  unrolled (`proxyBoxPositions`, the lamps' proxies'), the back faces kept,
  into `r16float` beside a `depth32float` attachment of its own.
- **Drawn whole on every frame it is UPDATED**, on the next frame our
  renderer prepares, into the frame's encoder ahead of every pass recorded
  after it: cleared to lit, then every instance, as the generator re-rendered
  every frame from the proxy's thin instances. **An update holding no proxy
  OWES a clear**, if it holds any, on that same next frame — Babylon's empty
  frame, and never sooner: an empty update made AFTER a frame's render (the
  card's last, `finishBakeWait`) must leave that frame's map alone, and a
  first cut that cleared at once, by a submit of its own, landed the clear
  BEFORE the frame's recorded draw (the host's encoder is submitted at the
  frame's end) and left the death cam's stand-in in the map for the rest of
  the bank. Only a SECOND update with no frame prepared between — a state our
  renderer prepares nothing in, which no state measured is (every state
  prepares every frame, above) — clears at once, into the
  host's prepare encoder, behind anything already recorded there.
  A rung change re-makes the texture AFRESH whatever its size (as it was
  while Babylon's wrapped view of it, let go with it, destroyed it too, until
  X5.4h) and draws the proxies last packed from where the light stands, as a
  fresh generator rendered its first frame; a new light direction re-states
  the map the same way.
- **Our frame binds the texture itself** (`ShadowBindings`' `own.bodyShadowMap`),
  as the world's maps. Babylon's readers sampled a WRAPPED view
  (`wrapShadowTexture`) until `BABYLON_EXIT.md` X5.4h, which went with
  Babylon's engine: the cel materials that held it neither drew nor compiled by then.
- **Measured against the generator** (X4.1c): a temporary twin of the old
  generator, fed the same instances and the same light in one page, read back
  texel for texel over live rounds on all seven maps with the window walked
  over bodies and hulls, and through a rung walk — the numbers are in
  `BABYLON_EXIT.md`'s X4.1c note.

**The reflection bake is drawn by our side too, into cubes it owns**
(`BABYLON_EXIT.md` X3.6c, `render/ProbeBake.ts`): what a face is and what
`ReflectionSystem` still decides are in "The glazing and the reflection
bake" above; what it owes this frame is below.

- **It changes hands by the handover's rule for the casters.** Every taken
  surface and scatter part is in `PASS_PROBE`; the emissive PALETTE is in it
  with its positions and its slots (`WorldBlocks.addEmissive`), one group a
  palette material, cut after every drawn group's and ahead of the casters' —
  inside the main view's count since X3.6d, for the glow's mask, and drawn by
  the main pass too since X3.6e, with the same pipelines a face uses
  (`WorldBlocks.mainPalette`); a fire is left out. The world is handed to
  `ProbeBake` at the cut, with the install's failure, and a failed palette
  pipeline (the view answering unready) or anything else the bake cannot
  draw fails the world (X3.7b; until then it queued the install again on
  Babylon's bake, which X3.7c deleted).
- **A face draws through the main pass's own draw code**, parametrised by a
  view (`DrawView`: `drawClusters`, `drawScatter`, `bind`, `drawPalette`) and
  never copied;
  the palette's program binds the cel fragment's whole group 0, so one bake
  frame bind group serves both. **A face is recorded only when every group
  it draws can draw** (`ProbeWorld.drawable`) — a released probe waits whole
  rather than bake a hole.
- **It is a LATE prepare** (`Renderer.onFrame(prepare, true)`), after the
  world's maps and the atlas whatever order the two were added in, because a
  face samples both.

### The textures the game paints

**Every texture the game makes for itself is OUR renderer's**
(`render/TextureMaker.ts`, `Renderer.textureMaker`; `BABYLON_EXIT.md` X5.4d),
and each is made exactly as Babylon 9.28 made it — read off the device at the
step's BEFORE, every level of every one a frame binds byte-compared: the grounds' albedos and
height maps (`world/textures.ts`), the ash's mote, the
scorch, the blob, the clouds' shadow field, the lit
texel, the no-cloud texel and the water's foam. **The canvases stay the game's
painting** (`newCanvas`: a document canvas, as `DynamicTexture` made one, or an
`OffscreenCanvas` where there is no document), handed over as a `Picture` — the
canvas, whether it is flipped, whether it is mipped and how it is sampled.

- **Format, usage and size are Babylon's**: `rgba8unorm` (`rg8unorm` for the
  cloud field and the no-cloud texel), usage `COPY_SRC | COPY_DST |
  TEXTURE_BINDING | RENDER_ATTACHMENT` (23) on every one, the full chain where
  mips were asked and one level where not, viewed whole.
- **A canvas is uploaded by `copyExternalImageToTexture`** with its `flipY`
  (`DynamicTexture.update()`'s default true) and
  `premultipliedAlpha: false`; a raw texture by `writeTexture` (Babylon wrote the
  cloud field's 512-byte rows through a mapped buffer, the same bytes); the foam
  by `createImageBitmap` over its bytes as `LoadImage` made one.
- **The mip chain is Babylon's filter**, through the cache's one mip pipeline,
  the reflection bake's own (`render/cubeMips.ts`): level by level, a strip of
  four corners sampling the level above through a sampler that states only
  `minFilter: "linear"`. Babylon built that pipeline synchronously at its boot;
  ours resolves when it resolves, so **a mipped texture has no view until its
  chain is recorded**, and no draw ever samples a
  half-made chain.
- **A sampler is the descriptor Babylon's cache made** (`SAMPLING`,
  `anisotropic`): flat for a texture with no mips (linear, no mip filter, the
  LOD held at 0, clamped — the canvases' and the lit texel's), anisotropic at
  the texture's level where Babylon turned anisotropy on — a mipped texture at
  trilinear (4 by default, the grounds' 8) and the cloud field at bilinear with
  no mips (`useMipMaps || samplingMode === 2`) — and `w` repeating on every one.
- **A picture is made ONCE** (`picture` keeps one texture a `Picture`), and a
  texture released (`release`: the puff with its rings) is
  destroyed after the next frame's submit, never inside a frame that may bind it.
- **The foam is the page's pending data while it decodes** (`Game.pending`,
  `core/PendingData.ts`; the scene's, as Babylon's `Texture` was, until X6.1h),
  so the page's readiness — what the bank and `npm run shots` read a frame by,
  `scene.isReady()` until then — waits for it exactly as it did.

## The bodies, ours: every soldier an instance of its kit

**Every body the page draws — a `NetSoldier`'s rig, a corpse, the death cam's
stand-in — is OUR renderer's since `BABYLON_EXIT.md` X4.1d**
(`render/BodyDraw.ts`, its programs `render/bodyProgram.ts`), and no rig is
a mesh. A rig is its joints (`rigJoints.ts`) and a list of fifteen
SEGMENTS hung off them; what a segment LOOKS like is its side's KIT
(`SoldierModel.soldierKits`), built once a side — the first rig of the side
builds it — and uploaded once, both kits end to end. Each frame
`Game.drawBodies` writes every drawn body's segment matrices (its own local
times its joint's world, `writeRigDrawing`: the matrices `drawRig` handed
Babylon's meshes through `freezeWorldMatrix` from X4.1a to X4.1d, bit for
bit) and hands them over; the renderer draws them in the main pass at
`"beforeAlphaTest"`, installed AHEAD of the world's draw, and the visors
again, first, in the glow's mask.

**Which bodies are drawn is still decided where it was.** The fog-wall gate
is the roster's (`NetRoster.update` switches a body off past
`bodyDrawDistance`) and the ragdoll pool's; the size gate's whole-body drop is
`WorldCulling`'s, measured once a body a frame off its root's capsule
(`measureRig`) — it files no mesh for a pool any more and answers by index
(`drawsBody`), which is what `drawBodies` reads. The visor goes with its body
in every case: it is a segment of the body, not a mesh the emissive exemption
could keep. (A corpse is still measured at its ROOT, which only sinks while a
blast throws the torso up to 4 m from it — a body's projected size at the
gate's ~810 m moves by under 1% for that. X4.1e kept it there on purpose: the
distance fade's zero rests on the measure lying within a radius of the point
the roster switches the body off by, which a corpse's root does and a thrown
torso does not — see the next paragraph.)

**A body LEAVES by a FADE, at both edges, and never pops**
(`BABYLON_EXIT.md` X4.1e, `PERF_PLAN.md` A4). `WorldCulling.offer` answers
how much of a body is drawn (`bodyFade`, 0 to 1) off the same one measure the
size gate reads, the lesser of two ramps (`CONFIG.graphics.culling
.bodyFade`): over the last `distance` share of `bodyDrawDistance` (pushed to
it with the roster's and the pool's copy, `setBodyDrawDistance`), and between
`minPixels` and `size` times it in projected pixels. **A fade built for one
edge misses the other** — on a phone the size gate is the nearer. The
distance ramp ENDS one measure-radius short of the distance: the roster
switches a body off by its POSITION (its feet), which lies inside the
measure's sphere, so from one eye the two distances differ by at most the
radius and the fade reaches zero before the switch can turn the body off — a
fade above 0 only ever on a body whose switch is on, no second reading of the
roster's point, and no pop at its end. **It is one eye only up to a frame**:
the roster reads the camera in `updateWorld`, before the frame's camera
update moves it, and the cull after (`followEye`), so at the switch the fade
can be above zero by one frame of the eye's travel over the band — at 60 fps
~0.004 sprinting on Sarab, ~0.014 on the 78 m maps, ~0.02 in the helicopter
(twice that at 30 fps); measured 0.0013 at most. Below 1/32 the screen door
keeps no pixel at all. The size ramp's
zero is the gate's own test, so the drop is where it always was. Measured at
3440x1440: a soldier walked out on Sarab's highway fades from whole at 269 m
to nothing by 298 (the switch is at 300); a rank of sixteen on the proving
ground thins from whole at ~720 m to nothing by ~1060 (the gate is at ~1075).

**The fade is a SCREEN DOOR, drawn by a faded twin of each body program**
(`render/bodyProgram.ts`): a fading body's pixel is kept while its fade is
above the pixel's rank in a 4x4 Bayer matrix and discarded otherwise, so a
fade of `f` keeps `round(16 f)` of every 4x4 tile and the kept set only ever
shrinks as `f` falls. The value rides the FRAGMENT stage — a storage array
in a group of its own (`BODY_FADE`, group 3, fragment-only), read through the
flat body index the visor's stage already handed the mask — because the
vertex stage is at its ceiling of eight storage arrays. `Game.drawBodies`
writes the whole bodies first and the fading ones after them, and each rank
draws the whole ones with the plain pipelines and the fading ones with the
faded twins (`firstInstance` past the whole), so a frame with nobody fading
is exactly the draws it was and a body still lands in its own order; with
some body fading a rank is up to four draws. All six pipelines are asked at
`Game`'s construction, so the warm-up waits for the twins too and a first fade
compiles nothing. Four consequences are decisions, not accidents:

- **The pattern is keyed on the PIXEL and nothing else** — no clock, no frame
  count — so a still body under a still camera keeps the same pixels every
  frame; a moving one slides over a fixed pattern, as any screen door does.
  At the size edge a body is three to six pixels, which no 4x4 pattern can
  give sixteen levels: each of its pixels is kept or dropped by where it
  lands, so the fade there is a fade of HOW MANY bodies' pixels survive (in
  expectation `f` of them), and a moving one twinkles before it goes. That is
  the price of a fade on an opaque, depth-writing body (`visibility < 1`
  would be a different, blended pipeline and a sort), and it is paid only in
  the band.
- **The visor drops the same pixels in the main pass and in the glow's mask**:
  one vertex module for both, both passes full-size, the same Bayer rank — so
  a discarded pixel never blooms, and a body still drops WHOLE, its emissive
  with it.
- **The ink is left alone.** A kept pixel writes depth and is inked like any
  silhouette pixel; a discarded one shows the scene behind it, unchanged
  (measured: the body-minus-empty difference is black in the holes at every
  step). At the distances the edges sit at the ink has mostly faded with the
  fog anyway.
- **The shadows do not fade.** The bodies' map and the lamps' atlas cast off
  the proxy boxes while the body's switch is on (`rig.enabled`), as the size
  gate never reached them either; the bodies' map gathers within its window's
  side of a focus 8 m ahead (56 m at most), short of every shipped map's
  distance fade (70 m at the earliest, the 78 m valleys), and a screen door in
  a shadow map would be a pattern in its texels, not the screen's.

**A draw is a RANK, and the rank is the load-bearing part.** Babylon's group-0
opaque queue was sorted nearest-first (`Game`'s `setRenderingOrder` until X6.1h, the
bounding sphere's centre off `camera.globalPosition`), so a rig's fourteen
meshes went down nearest first — and under LEQUAL the LATER of two equal
depths wins. At 250 m the depth buffer cannot tell a visor 3 cm proud of the
face from the face, so the face, drawn after it, won and the visor was not
drawn; measured, the first cut drew the matte segments in one draw and the
visors after them, and `sarab/rig-far` moved 73 pixels (max 200/255: a
visor drawn amber where Babylon drew the face) and `rig-near` two, at a
visor's edge against the brim. So each frame the render PULLS each body's
order (`Game.bodyPull`, inside the render, where `globalPosition` — the
inverted view matrix's translation, never `camera.position` — is this
frame's): its segments' bounding-sphere centres (`writeRigCentres`, each
segment's own extent as Babylon's `BoundingSphere` made it) by squared
distance, a STABLE sort with the kit's order breaking a tie, as
`Array.prototype.sort` broke it over meshes made in that order; a segment
switched off (the launcher) last. And each draw is one RANK of every body at
once: rank `r`'s matte segments in one non-indexed draw, each instance (a
body) pulling its own `r`th segment's corners out of `indexData` through its
kit's range table and drawing nothing past them, and rank `r`'s visors in
another where some body has its visor there. So every body's segments land in
its own order, and the main pass is at most twice the segment count — 30 —
however many bodies (Babylon's was fourteen a body: 672 at Sarab's 48), and
twice that on a frame some body is FADING (below). The
price is VERTEX work: a rank's draw runs to the longest segment any body draws
there, times the bodies, so a body costs up to ~13k vertex invocations
against its 5,340 corners, the surplus exiting after four storage reads — and
a new segment is a new rank, a longer one paid at every rank it lands on
(`SoldierModel`'s header). What
is NOT reproduced is the order ACROSS bodies, and against Babylon's own
opaque meshes (a blade of grass): both matter only where two of them meet at one
depth, which takes two bodies standing in each other. (A hull was one of
those meshes until X4.2b; it is ours now and drawn AHEAD of every body, where
Babylon's queue drew it — "The hulls, ours".)

**What a rig does not carry reads what Babylon's empty vertex buffer read**:
ONE float32 0, which WebGPU widens to a vector as (0, 0, 0, 1) — so `uv` is
(0, 0) and `color` is (0, 0, 0, 1), the baked occlusion UNoccluded. The first
cut read `color` as zeros and darkened every body (`rig-near` 1.1% of pixels,
mean 5.7/255 over the body). `CLAUDE.md`'s "neutral values are the GL
defaults" is this rule.

**The two materials are RECIPES, and the visor is the emissive palette.** The
matte segments are the cel program with the kit palette in the material's own
block (`CEL_OWN_PALETTE`: the frame's `celPalette` is declared only without
it, so every other variant's offsets stand; `CelMaterialFactory
.bodyCelRecipe`); the visor is the emissive palette's program over a table of
the two sides' visor colours (`bodyEmissiveRecipe`, its `uv2.x` the side's
slot, the fog band the factory's), which is what `getEmissive(visor)` and
`EmissiveFog` drew, number for number. Its bloom is per BODY, as Babylon's mask
was per mesh: `GlowRules.colour` of the visor's centre, pulled with the order,
read in the mask through a flat `vBody`. The mask's draws are the visor ranks
again by the SAME vertex module, so its LEQUAL ties against the depth the main
pass's visor wrote.

**Eight storage arrays is a CEILING.** `maxStorageBuffersPerShaderStage`
defaults to 8 and the device asks for nothing more, so the ranges ride the
head of `indexData` and a body's kit the head of its order; the first cut had
ten and every round failed with "the number of storage buffers (10) in the
Vertex stage exceeds the maximum per-stage limit (8)".

**Its pipelines are asked once, at `Game`'s construction**, so the warm-up's
wait for ours covers them and no body is stood up under the card to compile
one (the death cam's stand-in was, until X4.1d). **A failure is the round's**,
X3.7's and X4.1c's routing: a pipeline that fails (that install's and every
one after it), a refused main pass or mask while installed, tells
`Game.worldFailed` with the install's owner. It is installed with every map,
each a ROUND's since X5.3c deleted the map editor's build (which drew no
body), and the menu has none.

## The figure: a soldier up close

**A body big enough on screen is drawn as a skinned FIGURE and not as the
fifteen blocks above** (`entities/soldierFigure.ts`, `render/FigureDraw.ts`,
`render/figureProgram.ts`): a person in creased cloth with a load strapped to
them, both hands closed on a rifle. ~24k vertices a side against the far body's
~3k, one indexed draw a side for the cloth and gear and one for the lenses,
however many bodies are near.

- **It is the same rig.** Seventeen joints of it (`FIGURE_JOINTS`,
  `writeRigFigure`), three of which exist for the figure and are turned with the
  pose: each HAND stands as the rifle does whatever the forearm behind it is doing,
  so the fingers are always on the grip and the cuff takes up the difference, and
  the PELVIS stands as the feet do under a chest that leans and turns. None is a
  ragdoll bone; a corpse keeps the last turn written.
- **The bend is a blend of two ROTATIONS about their shared pivot.** A vertex names
  a joint, the one it hangs off and a share (`figure.ts`' `Bind`), and lies in the
  first one's frame. Blending the two matrices, as a plain skin does, pinches an
  elbow flat at the 120 degrees a shouldered rifle folds it to; blending the axes and
  squaring them off again keeps it round, needs no bind pose, and costs one
  normalize more. It rests on the first joint's origin being fixed in the second's
  frame, so the pair is always a child and what it hangs off.
- **It is shaded off its NORMALS** (`CEL_SMOOTH`): a sleeve is one sheet whose bands
  follow the folds. Gear is flat because its normals are, face by face, so one
  program draws both. The far body stays faceted, and at the size they swap the
  two are the same picture.
- **WHICH a body is is `WorldCulling.bodyNear`**: its measure's size on screen
  (`CONFIG.graphics.culling.figure`), in CSS pixels as the size gate is, with a band
  between coming in and going out so a body at the edge does not flicker. ~47 m at
  1080 lines and the hip's field; raising a sight brings a man at 100 m into his
  clothes. A finger for a pointer takes 1.6 times the size, ~10 m on a phone. **A body
  that is FADING is never near**, since the screen door is the far body's.
- **The two bodies are ONE design.** The far one is cut to the figure's masses and
  painted from the same kit, so what arrives is detail: change a silhouette in one
  and change it in the other, and photograph the pair at the swap.
- **The lenses go down after the cloth**, so where the depth buffer cannot part a
  lens from its frame the lens wins, and `figure.range` ends the tier before that is
  every pixel of it. Their bloom comes down with nearness (`figure.bloom`): an accent
  two pixels wide at the edge is a lamp in the face at two metres.
- **Measured** at 1080p on the RTX box with sixteen filling the view: `gpu.frame`
  2.74 ms as figures, 2.58 as far bodies and 2.68 with none at all, so ~0.16 ms.
  Building both sides is ~0.1 s, once, at construction.

What it is NOT: it casts nothing of its own (a soldier's shadow is
`RAGDOLL_BONES`, whichever is drawn), it is hit by nothing, and nothing in the
simulation has heard of it.

## The hulls, ours: every vehicle an instance of its kind's kit

**Every hull the page draws — a tank, a truck, a helicopter, in its livery or
wrecked — is OUR renderer's since `BABYLON_EXIT.md` X4.2b**
(`render/HullDraw.ts`, its program `render/hullProgram.ts`), and no hull is
a mesh: X4.1d's shape for a thing with no emissive. A
rig is its joints (X4.2a) and its SEGMENTS (`vehicleRig.HullSegment`: the
joint, and how far its driven parts have run). **What a segment looks like is its
KIND's, built once, and a side is a table of colours over it** (`HullKit.segments`,
the same objects in both views, and `HullKit.paints`): the first rig of a kind
merges it (`segmentOf`), every later one hangs the same segments without making a
part, and all three are built at `Game`'s construction (`vehicleModels.hullKits`)
and uploaded once, end to end. A kind narrower than the widest is the widest with
its missing segments empty. Each frame `Game.drawHulls` writes every present hull's
segment matrices (`writeHullDrawing`: its joint's world) with a kit WORD — the kit,
and a bit for the charred paint, which the renderer turns into the drawing, where
that side's colours begin in the palette, and the bit — and hands them over; the renderer draws them in the main pass at
`"beforeAlphaTest"`, installed AHEAD of the bodies' draw and the world's, as
Babylon's opaque queue, the hulls' meshes in it, drew ahead of both.

**A draw is a RANK, for the bodies' reason** ("The bodies, ours"): each frame
the render pulls each hull's order (`Game.hullPull`, `bodyPull`'s sort — the
segments' bounding-sphere centres off `globalPosition`, stable, the order of the
model's `segment` calls breaking a tie). So the main pass draws at most one rank a
segment of the widest kit — the tank's 15 — whatever the fleet. **A segment is a
MOVING PART and never a colour**, since a vertex says which colour it wears: merged a
colour at a time, as these were, the truck was 26 ranks. The price is vertex work, as for bodies: a rank runs to the
longest segment any hull draws there, times the hulls.

**The paint is a FLAG, and the material one recipe.** Babylon drew a hull's
meshes with one `get(hex)` material a colour and repainted a wreck by
swapping every mesh's for the charred one. Ours draws every segment with the
cel program under `CEL_OWN_PALETTE` (`CelMaterialFactory.hullCelRecipe`): one
table of every colour any hull kit is painted in plus the charred one
(`vehicleRig.hullPalette`), each vertex counting its colour from where its side's
begin — and a hull whose word carries `HULL_CHARRED` reads the charred slot instead
(`hullProgram.ts`' prelude), every corner of it, its marks a burnt steel's. `paint`
writes the flag (`VehicleRig.charred`), `reset` clears it. No hull part has ever been
emissive, so nothing of a hull is in the glow's mask (the rule in `vehicleRig.ts`'
header).

**A colour may be a coat OF something, and that is the whole of a vehicle's paint**
(`HullPaint`): a `kind` lays that surface's painted marks on it and lets the map's
dirt climb it, `worn` finds its arrises ("The paintwork"), and a colour that says
neither is a flat fill: a seam, a lens, the accent. The
bodies' eight storage arrays are the ceiling and a hull had two standing empty, so it
is packed: `uv2.x` is the colour, the kind and the drive in one word, `uv` and
`uv2.y` the three distances to a worn edge, `color.z` how deep it stands in the dirt.
The variant says `CEL_HULL`, and four things are the hull's own
(`CONFIG.graphics.paintwork.hull`): its worn edge is a fixed centimetre or so and not
a share of the distance, its marks last twice as far, its dirt is laid where the
pixel is on the PART (in world space it crawls over a moving hull) and climbs as high
as its model says (`soil`, or less for one that only stands in it), and plate of kind
`armour` is CAMOUFLAGED — two tones of its own colour, cut as hard as a band of light.

**Two kinds of part move without a joint** (`HullDrive`, `docs/vehicles.md`): a
belt's link goes a share of the way to the next link's place, and a wheel turns about
its axle, both in the vertex stage, by the one figure their segment holds
(`HullSegment.run`). It rides in the fourth of the matrix's first column, which is 0
in a matrix and is put back to it, and what drives a vertex rides in its `color`,
which a driven part has no other use for: its depth in the dirt is one number for the
whole gear.

**Which hulls, and which of their segments, is decided where it was.** A hull
is drawn while it is on the field (`Vehicle.present`, which the view turns
into the rig's one switch, `VehicleRig.enabled`), and the size gate is asked
PER SEGMENT, as it was of the meshes while they were loose candidates:
`WorldCulling.keepsSphere`, the same `tooSmall` from the same eye and scale
`offer` used, of each segment's world bounding sphere composed THIS frame
(`BoundingSphere._update`, operation for operation, off the kit's local
sphere), a dropped segment written as a zero matrix the program draws as
nothing. **It is deliberately not a whole-hull drop, and it stays so** (the
project owner's decision, 2026-10-31, `BABYLON_EXIT.md`'s "Decisions that are
yours"): dropping a hull whole would draw at range every small part — a whip,
a cupola gun, a gun ring — the gate drops there today, and the hull itself
would only go past the fog on most viewports (~1.5 km at 1080p, ~540 m at
832x384), so a hull's small parts keep leaving one by one, here. A3's detail
tier (X4.2c) stands on a whole-hull measure of its own, used for its swap and
nothing else, ON TOP of this gate; and the hull's draw distance (X4.2d, below)
fades at that distance only, there being no whole-hull size edge to fade at. And
because the sphere is the frame's own, the drop cannot latch
on stale bounds (X4.2a's fix holds by construction); where Babylon's gate read
the bounds of the PREVIOUS frame's freeze, ours reads this frame's, which
differs only on the frame a moving part crosses the gate's edge. **The
FRUSTUM is the render's to answer**, as it was Babylon's for a mesh: the pull
switches off every segment whose world sphere is outside the camera's planes
(`Game.hullPull`, `BoundingSphere.isInFrustum` — the default sphere-only
strategy — against the frame's planes, `Game.frustumPlanes`, the scene's until X6.1f), so a hull out of frame costs no draw and no vertex: without it the
first cut drew all six of Sarab's hulls at every bank vantage, +25 draws on every
census row of an armour map that frames none.

**A far hull draws its REDUCED set: the detail tier** (`BABYLON_EXIT.md`
X4.2c, `PERF_PLAN.md` A3). Each model names the `segment` calls that drop at
range — its `DETAIL` list: what is bolted on the tank's hull, turret and running
gear and its cupola gun's ring, what is bolted on the truck's body and gun, and on
the helicopter's skids, body and rotor — and `segmentOf` flags every
segment those calls make (`HullKitSegment.detail`). The question is asked
ONCE a hull, of a whole-hull MEASURE this step added for it and nothing else:
one sphere a kit, the bounding sphere of its every vertex at rest in the root
joint's frame (`HullMeasure`, taken at the kit's build), hung on the root's
world this frame (`measureHull` — scaled by the matrix's own scale, never
`BoundingSphere._update`'s largest-component radius, which a turned matrix
inflates by up to √2 and would put the swap up to 41% further out as a hull
turned). `WorldCulling.keepsDetail` asks it with `tooSmall`, from the size
gate's eye and pixels a radian, against `CONFIG.graphics.culling.hullDetail`
(32 px); under it, `writeHullDrawing` writes every detail segment as nothing.
**It is a swap on top of the per-segment gate, never in place of it**: no hull
leaves by it, a hull drawn in full has its detail segments gated one by one as
ever, and no segment but a detail one is touched. One pipeline either way. **Why 32** (measured on the tank before this one, whose
detail was its wheels): at 32 px a tank's measure (11.1 m) puts the
largest detail part, the idler's 0.72 m disc, at ~2 px and a road wheel's hub
at ~1.6, so what goes is a part that has already stopped reading as one;
photographed full against reduced on open ground at an 832x384 view, where
the swap is nearly unfogged, 33-48 pixels of a tank change at up to
98-139/255 across 24-32 px with no knee and no visible step in a walk
through it, and 1-5 of a truck; ~100 of a tank at 48, and by 64 the wheels
are a row of dots that visibly go (X4.2c's note). The 3440x1440 photographs
read smaller only because Sarab's fog is ~85% at that view's swap (its
linear ramp 92% along; the shader mixes in the ramp's square); a desktop
player on Cinderhaven meets it under 7-15% fog (27-38% along), as the phone's
photographs show it. In the world that is a tank at ~527 m and a truck at
~348 m at 1440 rows and the hip field, ~395 and ~260 m at 1080, ~141 and ~93
m on a phone's 384 — nearer exactly where a pixel is bigger. **There is no
hysteresis band at the swap, and that is accepted** (the project owner,
2026-10-31): a hull held at its swap distance toggles its reduced set on
every crossing — a phone player strafing ~4 m around 141 m from a parked
tank sees a ~48 px twinkle at its nose — exactly as the per-segment gate,
which has no band either, toggles a part. **The bank's `cinderhaven-tank-far`
row frames a tank just past the swap**, the one row that sees the tier, and
it sees it only in a pixel comparison of two `--keep` directories (the tier
is ~55 pixels of the frame, far under `--check`'s mean tolerance). What it
saves is the detail segments' vertex work for every hull past it, and a
rank's draw when every hull drawn there has dropped its segment at that
rank: our renderer had already folded a hull's CPU cost into its ranks
(X4.2b), where A3's +6.5% was measured as
Babylon's per-mesh cost.

**A hull FADES OUT at its map's draw distance, never pops** (`BABYLON_EXIT.md`
X4.2d, `PERF_PLAN.md` A3's distance): `EnvironmentSpec.hullDrawDistance`
(`docs/world.md`'s overrides — absent is NO distance, every hull at any range,
and a stated one is floored at a hull's gun reach so no setting buys an unseen
shooter) is pushed to the cull, and `WorldCulling.hullFade` answers how much of
each hull is drawn, once a hull, off its whole MEASURE composed this frame
(`composeHull`): a ramp over the last tenth (`CONFIG.graphics.culling
.hullFade.distance`), the distance from the eye to the measure's centre,
ending AT the distance — a hull has no switch at range for it to beat, as the
roster's is for a body. At the distance ONLY: the per-segment size gate still
answers for every segment of a fading hull, and no hull is ever dropped by
its size. **It is the bodies' screen door to the bit**: a faded TWIN of the
hull program (`hullProgram.ts`' `faded`) is the plain vertex stage handing
the pixel its instance (`vBody`, flat, last) and the ONE faded cel pixel a
body's matte segments are drawn with too (`bodyProgram.fadedCelFragment`),
the fade read in the fragment stage's group 3 (`BODY_FADE`) — the vertex
stage stays at its eight storage arrays. `Game.fadeHulls` composes every
present hull and asks its fade, in the cull span straight after the cull
(since X4.2d's post-commit review, so the rotor wash is handed the same fade:
`docs/vehicles.md`), and `Game.drawHulls` drops one faded to nothing (no
instance) and hands the hulls drawn WHOLE over first and the FADING ones after
(`HullDraw.commit(n, whole, …)`, `fades`); each rank draws the whole ones by
the plain pipeline and the fading ones by the twin (`firstInstance` past the
whole), so **a frame with no hull fading is exactly the draws it was** — the
same pipeline, the same order, no fade uploaded — and a hull still lands in
its own order. The shadows are not faded, as a body's are not: a hull's is
its collider box off its own fields, cast into the bodies' map only within
its window (56 m at most, far short of a floor that is ~419 m at its least)
and into the lamps' atlas only inside the reach of a lamp the eye chose —
the few ranked nearest it — so a hull past its distance casting there would
need a shadowed lamp chosen 400 m off; not seen, and not prevented. A frame with
a hull fading is up to two draws a rank — at most 30 hull draws for the
widest kit's 15 ranks, whatever the fleet — each GROUP's draw running to its
own longest range at that rank, and a group with nothing live there issuing
none (X4.2d's post-commit review; with no hull fading the whole group is every
hull, so the spans and draws are the ones a single group always had).
**The screen door's holes are INKED**, as a fading body's are: the ink reads
each hole's depth step, so at 3440x1440 a fading tank reads as a field of
small cross-hatched "x" marks rather than a smooth thinning — accepted with
the look (`docs/world.md`'s "What a map stating it owes").

**Its two pipelines — plain and faded — are asked once, at `Game`'s
construction**, so the warm-up's wait for ours covers both and a hull's first
fade compiles nothing in the round, and none is posed for it. **A failure is the round's**, the
bodies' routing: either pipeline failing, or a refused main pass while
installed, tells `Game.worldFailed`. It is installed with every map, each a ROUND's since
X5.3c deleted the map editor's build (which built no fleet and drew no hull), and the menu
has none. A capture says what it drew (`ProfileReport.hulls`, report version 22), since
Babylon's counter counts no hull.

## The weapon, ours: every surface a segment of one kit

**Every facet in the game is taken from where it is OFF THE EYE, never from the world
position** (`vFromEye`, written by `celVertex`, read by `celSurface`'s `facetNormal`, a
road's rim and the walls' relief). A facet normal is how the position differs from one
pixel to the next; at a hand's breadth that is a tenth of a millimetre, and a float32 a
few hundred metres from a big map's middle steps by a third of that. Off the world
position the rail of an aimed weapon sparkles on Sarab, an adobe wall there is sand from
a metre away, and a shop window's reflection is grain from two. It looks like
z-fighting and is not: there is one surface, and `npm run zfight` calls it `speckle`.

**Since `BABYLON_EXIT.md` X4.3c the player's own weapon is our renderer's, and
since X4.3d no viewmodel part is a mesh at all** (`render/ViewDraw.ts`,
its programs `render/viewProgram.ts`). Every rig's colour groups, magazines,
spent magazines, bolt, slide and warhead, every optic's housing, reticle and
GLASS, both arms, the throwing fist with its frag and pip or its bottle and
wick, the muzzle flash's petals and the kit screen's CARD are SEGMENTS
(`ViewSegment`, `entities/viewTree.ts`: the `Part` a builder made —
`drawnMesh`'s inputs — with the mesh's `isVisible`, its own switch, and its
`role`: opaque, glass or card), hung from the viewmodel's joints, and uploaded
ONCE, end to end, at `Game`'s construction: all nine rigs and every optic,
built up front as the meshes were. The two BLENDED surfaces, the glass and
the card, were the last to move, alone, because theirs are the only slots in
the frame that are load-bearing.

- **One draw a segment, one instance** — decided against a fold (`BABYLON_EXIT.md`'s
  "Decisions"): the finishes differ per group in spec and mirror as well as
  colour, and a fold re-orders equal-depth ties for an unmeasured gain. A draw
  is non-indexed over the segment's corners (`firstVertex` its first index in
  `indexData`), its instance the draw's place in the frame (`firstInstance`),
  whose matrix — the segment's joint's world as the tree's evaluation left it,
  read whole — is what `freezeWorldMatrix` handed the mesh. A cel segment is
  drawn with its material's recipe (`celRecipe`; matte, glossy and the mirror
  rung are one variant, `PLAIN`, differing only in values), an unlit one — a
  reticle, a bead, a post (emissive BLACK), the pip, the wick, a petal — by the
  emissive palette's program over the weapon's own table
  (`CelMaterialFactory.viewEmissiveRecipe`: one slot a `getEmissive` colour,
  the fog band by reference, alpha 1), as the visor is (X4.1d). A GLASS is
  drawn by that program's vertex module under a pixel of its own: what its
  unlit `StandardMaterial` (no fog plugin on it) wrote, `clamp(emissive)` at
  the material's alpha (0.12 the holo's disc, 0.07 the reflex's pane), out of
  a glass table its slot in `uv2.x` names — the colour and alpha now plain
  data on the segment (`ViewSegment.glass`), no material made at all. The CARD by a stage of its own:
  the vertex arithmetic Babylon's default vertex did, and the texel of its
  canvas, clamped, at an alpha of 0.
- **A HAND and its forearm are SKINNED, and are the only segments that are.** A
  segment with a `skin` (`ViewSegment.skin`, its joints) is drawn by the cel
  program's skinned twin (`viewCelProgram`'s second argument, `viewBend`): the
  bend a near soldier's figure is drawn with, over seventeen joints written after
  the frame's matrices in the same array, whose first is carried in the draw's own
  matrix. Both pipelines of a recipe are asked at construction. **At most
  `MAX_SKINS` of them are drawn in a frame**; a third arm on screen owes that
  number a look.
- **In Babylon's group-1 ORDER, because that order settles an equal depth.**
  Group 1's opaque queue sorted by `PainterSortCompare` — the material's
  `uniqueId` — over the order the meshes were dispatched, which was the order
  the cull offered them, which was the order they were MADE; V8's sort is
  stable. `Game.drawView` reproduces it every frame: the tree's evaluated
  segments insertion-sorted by their material's `uniqueId`, a tie going to
  the segment MADE first (`ViewMesh.slot`, the kit numbered in the order
  made). **Not the order the evaluation hands them over in**, which is the
  joints' walk (`ViewTree.syncSwitches`) and differs from the order made where
  an arm's joint was made before the other arm's segments — 4 of 14 draws on
  the rifle (X4.3c's review: the landed step had it, and no banked frame
  told — a tie only shows where two tied segments meet at one depth). Checked
  against the PARENT's own queue as it rendered. So a FINISH, which
  swaps a colour group's material for one the factory may have minted later,
  re-orders the draws exactly as it re-ordered the queue; the materials are
  the factory's, still made, so their ids keep their relative order.
- **Its DEPTH is laid first of all, at `"beforeWorld"`** (`ViewDraw.drawDepth`,
  `viewDepthProgram`): the opaque parts again by a vertex stage that reads a
  position and no more, writing no colour, so the world behind the gun — up to
  a third of the frame — fails its depth test instead of being lit and painted
  over. **The picture is the one without it, by construction**: the colour draw
  stays where it was, last, and the depth is stood BACK a hair, so it passes
  over it whatever two vertex modules round to; what is nearer than the gun
  beats both; and what is behind it, blended surfaces included, was painted
  over anyway. **A part's depth is laid only when its colour will be drawn that
  frame**, or it is a hole in the world, and never under the kit card.
- **At group 0's `"afterGroup"`**, the one draw at that point, in three runs:
  the CARD first (the last of group 0's blended queue it was), then the OPAQUE
  parts (group 1's opaque queue), then the GLASSES (its blended queue) — so the
  card covers the world, the weapon covers the card, and the glasses draw over
  the weapon. Into the world's depth with no clear, so the ink, the blur, the
  paper and the glow's occlusion name the gun by depth as they did; the cel
  parts write `opaqueAlpha`, the emissives 1, a glass its alpha accumulated,
  the card nothing.
- **A GLASS is blended exactly as `ALPHA_COMBINE` blends** — colour
  (SRC_ALPHA, ONE_MINUS_SRC_ALPHA), alpha (ONE, ONE), so ink behind a lens is
  attenuated by its alpha as it was — writes no depth, tests LEQUAL, and culls
  back faces over arrays that carry both (`DOUBLESIDE`), as the material's
  default `backFaceCulling` did. **The culling is required, not a default
  kept**: a `DOUBLESIDE` buffer is every triangle plus a coincident copy wound
  the other way (`geometry/primitives.ts`), so with `cullMode: "none"` a lens
  would blend BOTH copies, the holo's 0.12 landing as ~0.226 (1 - 0.88²).
  **A glass's look is PLAIN DATA** — `ViewSegment.glass`, its emissive colour
  (each channel the hex byte over 255, as `Color3.FromHexString` read it)
  and its alpha — and no Babylon material is made for one (the owner's
  decision of 2026-11-01: the twelve `StandardMaterial`s the glasses wore
  until then were bound to no mesh after X4.3d and read for those four
  numbers alone). Back to front, by the distance from the eye
  to each one's bounding-sphere centre, a tie to the one made first
  (`defaultTransparentSortCompare`, every glass at one `alphaIndex`) — an
  order only ever STATED, since one carried weapon wears one optic. Never in
  the glow's mask (`noGlow`), so a lens never blooms.
- **The CARD keeps `ALPHA_REPLACE_COLOR`'s factors** — colour (ONE, ZERO),
  alpha (ONE, ONE_MINUS_SRC_ALPHA) at a pixel alpha of 0, so the coverage
  channel is untouched (the card's two bullets below) — tests `always`,
  writes depth, and culls nothing; up only between `beginInspect` and
  `endInspect` (its joint's switch). Its 256-square canvas
  (`ViewModel.kitCard`, made at the first paint) is uploaded as
  `DynamicTexture.update` uploaded it — `copyExternalImageToTexture`, flipped
  in y, not premultiplied, into an `rgba8unorm` texture with one mip (none
  were asked for) — ONCE PER PAINT, which is once per move of the bay
  (`updateInspect`), and sampled by the sampler Babylon's WebGPU cache made of
  that texture: linear both ways, mips `nearest` with the LOD clamped to 0,
  clamped in u and v. A card never uploaded is not drawn.
- **The glow's mask**: the lit segments whose colour is above black and which
  carry no `noGlow` (`GlowPass.buildList`'s tests of a mesh's own), each at the
  bloom `GlowRules.colour` gave its mesh — its bounding sphere's centre off the
  segment's own bounds (`segmentBounds`, Babylon's `extractMinAndMax`), faded
  by the fog at its distance from the eye, pulled INSIDE the render where
  `globalPosition` is this frame's — by the main pass's own vertex module so
  the LEQUAL tie holds, in EVERY state: the weapon is the stage, which the
  kit screen keeps blooming, and the draw says so itself (`Game.glowAdmits`
  answers for the world alone). **LAST in that pass, as Babylon drew it**
  (`Renderer.addGlowMaskLate`, recorded at the pass's close by
  `recordGlowMask` since `BABYLON_EXIT.md` X5.4e — told until then by
  `GlowPass.onMaskCloseObservable`, the mask target's after-render, raised
  inside its unbind before the pass ended): after the palette and the visors (first) and after every mesh of
  Babylon's, blended ones included, which is where group 1 drew the weapon's
  emissives. The order decides any pixel two mask draws both pass — an exact
  depth tie between depth-writing draws (a tracer lying along a petal), and,
  with no tie, a BLENDED emissive that writes no depth in front of a lit
  weapon part — an impact's spark fading (an emissive under `visibility` 1,
  the mask's blend variant) between the eye and the reticle lands UNDER the
  weapon's colour, as it did. (A molotov's fire is NOT such a case: the
  flame's own material is opaque and writes depth — only its mask twin does
  not — so in front of the weapon it hides it in the frame and the mask
  alike, whatever the order.) The landed step drew the weapon first, ahead of
  even the palette; X4.3c's review raised it, and the owner decided on
  2026-10-31 to restore Babylon's order.
- **Installed for the SESSION, not the round**: the kit screen covers `menu`,
  where no map stands and `BodyDraw`/`HullDraw` are not installed, so the draw
  and its prepare are hooked at construction and every frame texture the cel
  pixel binds is published there (the gun on a kit screen raised off the title
  is the proof). A failed pipeline, or a refused pass while the weapon draws, is
  the round's failure while one stands (`Game.worldFailed`, through
  `ViewDraw.onFailed` at the install) and the console's otherwise.
- **What it must keep EVALUATING is exactly what it evaluated.**
  `ViewTree.draw` evaluates every surface switched on and visible — whatever
  its role, the glasses and the card included — through the `RenderCache`,
  settled at the render's
  evaluation id where the render evaluated, exactly as Babylon's
  `_evaluateActiveMeshes` stamped the nodes — the id OURS since
  `BABYLON_EXIT.md` X5.4b (`core/renderId.ts`), moved where Babylon's moved; narrowing it (to one role, say)
  would move the next frame's `muzzleWorld` and `throwHandWorld`, two command
  inputs (X4.3b's review, and X4.3c's and X4.3d's replay oracle, which proved
  it did not).
- **No longer a candidate**: the weapon leaves `WorldCulling`'s list, and so
  the size gate, the frustum and `isReady()` — a segment draws the frame its
  material's recipe exists, where a mesh whose new finish material was still
  compiling went undrawn for that frame. Every pipeline of it — the card's and
  the glass's among them — is asked at construction, so the building card's
  warm-up waits for all of them and poses nothing of the weapon
  (`Player.warmView`, which posed the put-away weapon for the glass's sake,
  went with X4.3d).
- **`kit:hash --models`** hashed a segment IN THE BYTES ITS MESH GAVE until
  `BABYLON_EXIT.md` X6.1a — a throwaway mesh made by the same `drawnMesh` on the
  same arrays and dressed with the flags the mesh carried, the card as the
  group-0 mesh it was — and since then off what the segment IS, its arrays and
  flags, with no Babylon (the script's header; `drawnMesh` went at X6.1g).

## The pools, ours: every piece an instance of its kit, all the marks one draw

**Every tracer, spent case, thrown frag and bottle, rocket in flight, laid
mine and bullet mark the page draws is OUR renderer's since `BABYLON_EXIT.md`
X4.4b** (`render/PoolDraw.ts`, drawn by the BODIES' programs,
`bodyProgram.ts`, labelled `pool`), **and every blast billow, glass shard and
rubble chunk since X4.4c** (the billows `render/BlastDraw.ts`, on the billow's
own program; the shards and chunks a third `PoolDraw`, the DEBRIS), **and
every FIRE since X4.4d** (`render/FlameDraw.ts`, on the fire's program: the
molotovs and, beside them, the world's) — and no mesh is made
of any: X4.1d's shape for things that never fade.
**And every spark, dust disc, scorch and blob shadow since X4.6e**
(`render/FadeDraw.ts`), which fade by `visibility` among the see-through
panes and so moved with the glazing, into one back-to-front sort of ours
("The back-to-front run"): the owner's decision of 2026-11-01 kept them
Babylon's until then, whole, so no pool was ever split across two renderers.
Every pool is on the round's DECLARED list (`Game.roundPipelines`, X4.4e),
each of its pipelines asked once at `Game`'s construction, so its first use
in a round compiles nothing BY CONSTRUCTION, and none is posed by the
building card's warm-up (the sparks, the discs, the scorch and the blob were
the last, until X4.6e).

**A piece is the meshes it was, as plain data** (`entities/pieces.ts`): a
KIT a kind — its segments, each a mesh until X4.4b: the arrays, a cel paint or
an unlit one, the local bounding sphere, the transform it was dressed with
and the segment it hung from — built ONCE by the view that made the first of
its meshes (`CombatFx.tracerKit`, `PlayerView.casingKit`, `GrenadeFx.kits`,
`AntiTankFx.kits`), so each material is still asked of the factory at the
point in its order it always was (a material's `uniqueId` is what more than
one Babylon sort ties on), and shared with the wire's pools (`NetGrenades`,
`NetOrdnance`, through `NetSession`). A PIECE is a node a segment — the mesh's
channels (`rotation`, or a `quaternion` while set), its `visible`, the
piece's `enabled` for the root's `setEnabled` — composed as
`computeWorldMatrix` composed the mesh (`composePiece`, `src/math`, bit for
bit). The pools move them exactly as they moved the meshes, with the same
`Math.random` draws in the same order (the bank's seeded clocks depend on it):
`GrenadeBody.begin`'s tumble, `RocketBody.place` — `lookAt` in local space and
`setDirection` with no corrections, operation for operation — the brass's
throw. A MARK is a slot of `BulletMarks` holding the world matrix and sphere
`freezeWorldMatrix` left on its mesh, composed once where it is stood.

**Two draws, both at `"beforeAlphaTest"` and installed AHEAD of the hulls,
the bodies and the world**: the pools' meshes were in Babylon's OPAQUE queue
(X4.4a measured it — none blended), which drew before every draw of ours at
that point, so a mark still goes down before the wall it is biased off, and
opaque draws through the depth buffer differ only where two depths tie.

- **The pieces: a draw is a RANK, for the bodies' reason.** Six kits — the
  tracer, the case, the frag, the bottle, the rocket, the mine — padded to the
  widest (the bottle's four); each frame `Game.drawPieces` writes every
  switched-on piece's segment matrices (`writePieceDrawing`) with its kit, and
  the render pulls each piece's segment ORDER (`Game.piecePull`: `bodyPull`'s
  stable sort off `globalPosition`, the kit's order — the order the meshes
  were made in — breaking a tie). Cel segments draw by the cel program under
  the kit palette (`CelMaterialFactory.poolCelRecipe`, `get(hex)`'s values
  with each colour a slot), unlit ones by the emissive palette's
  (`poolEmissiveRecipe`, `getEmissive` and `EmissiveFog` number for number,
  as a visor is). At most eight draws whatever the pools hold.
- **The marks: ONE draw, its instances SORTED.** A mark is one segment, so
  every mark is rank 0 and the GPU draws the instances in order — and two
  marks overlapping on one wall are coplanar at one bias, where the LATER
  wins an equal depth (LEQUAL). So `Game.markPull` orders the marks
  themselves inside the render, as Babylon's queue did: nearest first by
  the squared distance to the sphere's centre off `globalPosition`, the slot order (the meshes' order)
  breaking a tie, stable. A kit is a shape in a paint (`MARK_SHAPES` times
  `MARK_PAINTS`), the paint being a slot in the vertices; the pipeline carries
  `MARK_DEPTH_UNITS` as its `depthBias`, as the material's `zOffsetUnits` was.
- **The unlit parts bloom** — the tracer, the pip, the wick, the motor, the
  lamp — into the glow's mask after the palette's and the visors'
  (`PoolDraw.installMask`, asked after `BodyDraw.installMask`), by the same
  vertex module as the main pass (the LEQUAL tie), each piece's colour
  `GlowRules.colour` as `GlowPass` asked it of the mesh: its `getEmissive`
  colour faded by the fog at its sphere's centre (`piecePull`). A kit has one
  unlit segment at most, so the bloom is one colour a piece.

**The size gate reaches them as it reached the meshes, on THIS frame's
sphere** — the hulls' rule ("The hulls, ours"), so the drop cannot latch.
An unlit segment is exempt, as an emissive mesh was; a cel segment is asked
`WorldCulling.keepsSphere` of the world sphere `writePieceDrawing` composed
for it this frame, the one it is drawn with. **Babylon's gate read a STALE
sphere and that is dropped on purpose, by the owner's decision of
2026-11-01** (`BABYLON_EXIT.md`, "Decisions that are yours"): it read the
sphere as of the last frame it COMPUTED the mesh's world — only for a
candidate the gate let through and that candidate's ancestors, the LOCAL
sphere before — so a brass case first thrown farther from the world origin
than its 5 cm projects to the gate's 3 px (a few tens of metres at 1080p)
was dropped on its never-computed sphere and never drawn again from that
slot ("A WRONG DROP LATCHES" below), a mine's plate and a rocket's fins
likewise, and a thrown bottle's parts drew a frame late. X4.4b kept that
latch byte for byte; the commit after it took it out, its own picture
change (`fx-brass-far`, `fx-mine-far` and `fx-rocket-far` bank it). A mark
is frozen where it is stood, so its sphere is always the frame's. The FRUSTUM is not
asked: a piece outside it is clipped by the GPU and costs its vertex work, as
the drawn sets of a scripted probe show (X4.4b's archive note).

**The blast's billows (X4.4c): a BATCH a draw, on the billow's own program.**
Every batch `BlastFx` poses — one per blast slot, and one the sparks and the
burning fragments' trails share — was a thin-instanced icosphere on
`BlastShader`'s material, and is now one draw of ours, its billows instances
of one of the two icospheres (8 subdivisions for a slot, 4 for the small
batch), uploaded once off `createIcoSphere` (`src/geometry/`'s copy of
`CreateIcoSphereVertexData` since `BABYLON_EXIT.md` X6.1g; `render/BlastDraw.ts`,
`render/blastProgram.ts`, the WGSL `shaders/wgsl/blast.ts` — the material's
arithmetic statement for statement, an instance's matrix, `billow`, `warmth`
and bloom read where its thin instance's attributes and the mask's `glowColor`
were). The light, eye, fog and opaque alpha are the FRAME's, the very fields
`CelMaterialFactory` pushed onto the material; the rest is `BlastPaint`'s
block. **Everything Babylon asked of a batch is asked of the one sphere the
batch sets by hand** (`BillowBatch.centre`/`radius`, what `reConstruct` made
of its billows' extent for the mesh): the frustum test under the mesh's
culling strategy (`CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY`, the sphere alone,
off this render's planes); group 0's opaque order (nearest centre first, the
batches' own order breaking a tie, stable); and the bloom's distance fade.
A billow is EMISSIVE, so the size gate never dropped one. **The draws hang
at `"beforeAlphaTest"` AHEAD of the pieces** (the billows' meshes were in
Babylon's opaque queue), and **the mask's after the pieces'**, in the batches'
own order — the active list's, which the mask's queue kept (one material) —
each instance's bloom `GlowRules.colour` as `GlowPass` asked it of the mesh,
by the same vertex module, no depth written, LEQUAL. The icospheres are drawn INDEXED, so a
corner its triangles share is lumped once. A second `BlastDraw` is the column of ash over a
crater ("The eruption").

**The debris (X4.4c): every glass shard and rubble chunk, straight off its
body's POSE.** A shard is a kit of its own (its eight-cornered prism's
vertices rewritten on every cut, `PoolDraw.rewrite`, as `updateVerticesData`
wrote its mesh's) and a chunk is its box in each of two paints — the stone
and the map's EARTH, a slot of the draw's palette painted per map
(`CelMaterialFactory.repaintPool`), at the palette of the three `get`
materials they wore. Each frame `Game.drawDebris` composes every switched-on
piece's world off its body's pose as it stands and its scale
(`poseView.writePosedDrawing`: `computeWorldMatrix`'s arithmetic, `src/math`)
— the pose the meshes were written from until X4.4c, every write having
followed whatever moved it — and the render pulls them FRONT TO BACK by this
frame's world sphere, the meshes' order breaking a tie (`Game.debrisPull`).
**The size gate reads THIS frame's world sphere, the one the piece is drawn
with** — the hulls' rule and the pieces', so the drop cannot latch.
**Babylon's gate read a STALE sphere and that is dropped on purpose, by the
owner's decision of 2026-11-01** (`BABYLON_EXIT.md`, "Decisions that are
yours"): it read the world bounds as of the last frame the mesh's world was
COMPUTED — only for a candidate the gate let through — so a CHUNK, whose
bounds were computed once at its park a kilometre under the map, was never
drawn in a round at all, and a SHARD, whose bounds every cut rebuilt under
the identity, was measured from the map's ORIGIN once a burst and dropped
for good if that sphere was under the gate (about half of every Cinderhaven
pane). X4.4c kept that latch byte for byte; the commit after it took it out,
its own picture change, and with it the bank harness's refresh of the
pieces' spheres before its readiness check, which had restated
`scene.isReady()`'s world computes and so was the only reason the
`fx-blast-*` rows ever showed rubble (`fx-shards-far` banks a far pane's
burst). One draw (a piece is one segment), installed after the marks, no
mask (nothing in it glows).

**The fires: a FIRE a draw, on the fire's own program.** Every world fire — a
block's merge of `world/flame.ts` surfaces, taken from the build as the blocks
are (`BlockHandover.takeFire`) — and every burning molotov
(`GrenadeFx.fires`, a `FirePatch` a slot) is one draw of ours: one instance of
its surface under its matrix (a world fire's the identity, a molotov's its
middle), its bloom, and its BURN — how far it has caught and how much is left,
which the vertex stage and the pool spend per flame and per patch, and a world
fire's always full. The patches' arrays are in the same buffers, ahead of the
map's, and are written over only when one is LAID again. `Game.flamePull`
hands the draws over inside the render: a molotov while it burns, a world fire
while its block's cell is OFFERED (`WorldCulling.offersBlock`), each kept by
the frustum test of its sphere, nearest first in the main pass; the mask's in
list order, a `noGlow` world fire left out. A fire is EMISSIVE, so no size gate
reads it. The draws hang at `"beforeAlphaTest"` first of all ours but the one
run (`NearestRun`), and the mask's go down after the billows', by the same
vertex module, no depth written, LEQUAL. **No bake draws a fire**
(`FINDINGS.md` 51: one ENTERING the bake is a picture change of its own).

**What X4.4c's oracles hold it to**: the bank byte-identical — every `fx-blast`
row at every age, `fx-blast-hard-power2-billows`, `fx-shards`, `fx-glass`,
`fx-scorch`, `fx-molotov`; and a probe over 420 scripted frames (blasts on both
surfaces, a power-2, a molotov, three panes bursting, one 172 m from the
origin) reading Babylon's own render calls on the parent against what ours was
handed — every batch's draw, count and order equal in the main pass and the
mask, every debris order equal, no chunk drawn on either side.

**What X4.4b's oracles hold it to**: the bank byte-identical, its 25 `fx`
rows among the 109; a probe over 330 scripted frames (marks at the gate's edge
under a moving camera, bodies in flight, the wire's, the brass, and a phase
~150 m from the origin) reading Babylon's own render calls on the parent
against what ours was handed — every drawn set equal (330 of 330), every mark
order (182 frames, 4,782 marks) and every piece's segment order (905 pieces);
and `kit:hash --models` identical, each kit hashed IN THE BYTES ITS MESHES
GAVE (the script's header). Since the latch came out, the same probe finds
51 segment-frames Babylon never drew and none it drew that ours does not —
46 of brass, 5 of a thrown bottle's parts a frame early — every order still
equal. **Its pipelines are asked once, at `Game`'s
construction**, so the building card's warm-up waits for them — they are
the round's declared list's pools (`Game.roundPipelines`, X4.4e), posed by
nothing; a failure is the round's (`Game.worldFailed`); it is installed for a
ROUND's map only. A capture says what all five drew (`ProfileReport.pools`, report
version 26; the billows and the debris since 27, the fires since 28), since
Babylon's counter counts none of it.

## The particles, ours: Babylon's field, ported exactly

**Snow is WEATHER and the ash is not** (`ParticleSpec.falling`): its box rides the eye in height
as well as in plan, or a town on a mountainside has it at the shore alone, the band being 11 m
over the map's zero. And no mote of it is drawn under a roof: the draw's vertex stage reads a
height a metre (`systems/shelterMap.ts`, the top of the highest box over each). A field that is
not `falling` is bound a map of no cells.

**And it may be BLOWN ABOUT** (`ParticleSpec.flurry`), which with the roofs is all in these modules
that is ours and not Babylon's. It is the draw's vertex stage alone: the update steps every flake
down its own straight line, and `blown` puts it where it is drawn. Its eddies are a function of
the PLACE and of the field's clock, never of the flake, so neighbours go the same way and the air
bunches and thins; a waver of each flake's own is over that. The box is WRAPPED round the eye, so
a run does not leave the snow behind and none is spent under the floor, and what that would show
is faded: at the box's wall, at both ends of a life, and against the eye, where one flake is a
fog. The roof is asked of the DRAWN place. A field without one takes none of these branches.

**The one GPU particle field in the game is the ash — the map's motes, embers or
leaves (`systems/Atmosphere.ts`) — and it is our renderer's**
(`render/ParticleDraw.ts`, `ParticleField.ts`, `particleProgram.ts`,
`shaders/wgsl/particles.ts`): a compute update and an instanced draw, what Babylon
9.28's `GPUParticleSystem` on `ComputeShaderParticleSystem` did, PORTED rather
than rewritten. `Atmosphere` DECIDES the field (its box, colours, rate, lives,
blend, step) and draws nothing; `ParticleDraw` runs and draws every field, in ONE
list in creation order, a disposed field taken out. (The rotor wash was a second
feature set of it, with a cylinder emitter and gradients; it is billows now,
`docs/vehicles.md`.) A field needing another feature owes the port its own
compiled modules and its stride.

- **The WGSL is Babylon's AS COMPILED.** The three modules were read off the
  parent's device (`createShaderModule` at 312dc44) for the one feature set the
  ash uses — the update `BOXEMITTER BILLBOARD EMITRATECTRL`, the draw `BILLBOARD
  BILLBOARDMODE_ALL EMITRATECTRL TONEMAPPING 0` (no image processing, no fog, no
  clip plane) — and copied, every expression character for character. Only how a
  value ARRIVES changed: the update keeps Babylon's five bindings, and the draw
  pulls what Babylon fed it as vertex attributes (a slot's position, age, life,
  size, angle and colour at stride 96 bytes, a corner's offset and uv at 16) out
  of storage into the same private `vertexInputs`. `LeftOver` and `Internals` are
  Babylon's structs member for member, the clip-space y flipped by
  `internals.yFactor_` as Babylon's processor wrote it.
- **The buffers are Babylon's.** A slot is 24 floats
  (`_initialize`'s stride with its `alignDataInBuffer` padding); both buffers are made at the field's first
  update after a build or a reset, every slot dead and its seed drawn, and
  released by a reset. They ping-pong as `_targetIndex` did: the update reads
  the buffer it names and writes the other, and **the DRAW reads the buffer the
  update READ** — `_createVertexBuffers`' two lists are crossed and bound at the
  incremented index — so a frame draws the slots as the previous update left
  them. (The plan's brief said the draw reads what the update just wrote; the
  code says otherwise, and the port follows the code. No frozen row can tell,
  a held field's update writing what it read.)
- **The random numbers are Babylon's, in Babylon's calls.** A field's two
  `rgba32float` random textures, `randomTextureSize` × 1 and read by
  `textureLoad`, are drawn at `create` (4 × the width for the first, then as many
  for the second); the width is the DEVICE's `maxTextureDimension2D`, which
  Babylon's `getCaps().maxTextureSize` read (8192 on the bank's box), so another
  device keeps its own field. The seeds (4 a slot, in slot order) are drawn at the
  first update after a build or a reset. Nothing else draws: 65,536 at a mote
  field's construction, 4 × capacity at its first update.
- **The clock is Babylon's**: `updateSpeed` × the frame's animation ratio
  (`SceneFrame.animationRatio`, `|| 1`; `scene.getAnimationRatio()` until
  `BABYLON_EXIT.md` X5.4g, which ported `Scene.animate`'s arithmetic over our
  loop's delta, `FrameClock.getDeltaTime()`, with its 1..1000 ms clamp, into
  `SceneFrame.render`), read as the main pass begins, which is where
  `animate()` read it — after the ratio is set — on every frame the frame draws
  with the switch on (`ParticleDraw.enabled`, `scene.particlesEnabled`'s twin, the
  bank's freeze's alone to touch) and every STARTED field; a stopped field is
  still started, so it drains and is drawn, over the menu too, as Babylon's did.
- **The ready gate is Babylon's.** A field emits and draws nothing until its
  texture is ready and both its pipelines are built; and the first ready test
  after a build or a reset answers no, because it is the one that "creates" the
  update (`isUpdateBufferCreated`), so a field emits from its second ready frame.
  That one frame equals Babylon's only once Babylon's effects were CACHED: on a
  session's FIRST field Babylon's render and compute effects could take more
  frames to come ready, so ours can start emitting a few frames earlier there,
  under the building card (X4.7c's review). Nothing measures it — the probe opens
  its window at the first ready frame — and nothing shows it, the field running
  on the wall clock.
- **The emission is Babylon's**: the emit-rate-controlled arm of `render()`, line
  for line (`ParticleField.emit`), in doubles — the accumulator, the live count
  growing toward `ceil(emitRate × maxLifeTime)` under the capacity and never
  shrinking but on a reset, the emit range off the circular write pointer.
- **The update runs OUTSIDE the main pass**: a prepare of ours dispatches it into
  the host's prepare encoder (`FrameHost.prepareEncoder`, the frame's one encoder:
  inside the GPU timer, untimed by `gpu.cull`, being no cull). Babylon's dispatch
  ended the main pass from inside group 0 (`_computeDispatch`), which restarted
  with `load`; ours splits nothing, and the bytes say the split cost no pixel.
- **The draw is at `"particles"`** ("Our renderer's frame"): behind the turf,
  where the group drew its particle systems, in the one list's
  creation order. Each field is one instanced strip of four, `currentActiveCount`
  instances in slot order, unsorted, with no frustum test and no size gate (Babylon
  dispatched it to group 0 by its emitter); LEQUAL, no depth written, no cull, and
  `ALPHA_ADD` (an ember leaves the coverage alpha alone) or `ALPHA_COMBINE` (ash
  accumulates into it). The camera is handed in APART — the view, the projection,
  the view's inverse by `invertToRef` and the eye, read off the frame by `Game` as
  the frame draws (`ParticleCamera`) — never the frame's fused matrix, which is a
  different rounding. The mote texture is a painted canvas made as the
  `DynamicTexture` it was
  (`TextureMaker.picture`, "The textures the game paints").
- **No particle is drawn in the glow's mask, a shadow map or a bake**, as before.
- **Its pipelines are on the round's declared list** (`Game.roundPipelines`, "the
  ash": its update and its draw at BOTH blends, since a map change can flip one),
  so a field's first frame in play compiles nothing. A capture counts their draws
  (`ProfileReport.pools.particles`, report version 37); Babylon's counter no longer
  does.
- **What no row holds** (X4.7a's review): a particle against the see-through
  panes or the fades (the one back-to-front run, at
  `"beforeBlended"`), so the order there is held by construction (both points are
  ours, `"particles"` ahead of `"beforeBlended"`) and not by a frame. And no row holds a field
  MOVING: the probe does (its clock the frame's own path, the clamp included).

## Block visibility: how much of the map the frame walks

`ENGINE_UPGRADE.md` wall 1, and `src/systems/WorldCulling.ts` is all of it.

**The frame walked the SCENE and not the screen.** Babylon's
`_evaluateActiveMeshes` iterated every mesh it was offered, every frame, and did
a Map get, an `isBlocked`, a `getTotalVertices`, an `isReady` and an `isEnabled`
on each before it had decided anything — so the cost was `O(meshes)` whatever the
camera can see, and on this game's maps the mesh count is proportional to map
AREA. Measured (`ENGINE_UPGRADE.md` S0, wall 1): **1.10 us per mesh per frame**, which is 23.0
of a 30.3 ms frame at 1500 m and 7.6 of 10.1 ms at 900/300. Frustum culling did
not help; it was the decision this walk REACHED.

**The lever was `Scene.getActiveMeshCandidates`, and it stayed that lever
until the walk itself went** (`BABYLON_EXIT.md` X5.4f: the scene is never
rendered, so nothing asks it, and the candidate list is retired; the cells,
the reach, the size gate and the pools' fades this section argues are what
`WorldCulling` still decides for our renderer's culls).
This was the supported extension point — it is what `createOrUpdateSelectionOctree`
replaces — it was read in exactly one place, and a mesh left out of it was skipped
ENTIRELY rather than skipped cheaply.

**`WorldCulling` writes nothing onto any mesh, and that is the whole safety
argument rather than a stylistic preference.** No `setEnabled`, no `isVisible`,
no `isPickable`. Four things therefore cannot see it and none of them needed a
line of code:

- **Every ray.** `InternalPick` walked `scene.meshes` with the caller's
  predicate and never heard of the candidate list (no ray picks a mesh now). Verified adversarially:
  a thousand rays across the proving ground, fired with the reach at the map's
  fog wall and again with it wound to zero — every structure out of the frame —
  agreed on the mesh and the distance **1000 times out of 1000**.
- **The shadow map**, whose casters were an explicit `renderList`.
- **Every cube probe**, whose render list is explicit too — which matters
  because the bake now spends itself over frames and would otherwise bake holes.
  (Babylon's; our renderer's bake culls the map's own tables and has never
  heard of the candidate list.)
- **Every body's sweep**, which walked the collidable meshes when it was
  Babylon's `moveWithCollisions` and now reads no mesh at all (`CollisionField`,
  off `RayWorld`'s boxes).

Contrast `setEnabled(false)`, which costs all four of those AND buys less: a
disabled mesh is still in the walk, and merely shortens what the walk does with
it. That is what made the palette measurement's 0.67 us ("The paint palette",
below) and S0's 1.10 us disagree about the same number.

**Three classes of mesh, and which class a mesh is in is the design** — and
what our renderer draws is in none: since X3.7b it is no mesh at all. (A
fourth, **hidden** — the collider proxies, never offered at any distance —
emptied at `BABYLON_EXIT.md` X5.3e, when no collider was a mesh any more.)

| class | what | offered |
| --- | --- | --- |
| blocked | drawn map geometry carrying `metadata.block` — on a shipped build the glazing (a world fire, no mesh since X4.4d, is drawn by our renderer while its cell is offered: `offersBlock`); the cell's box is grown from EVERY record filed under its block, ours included | while the camera is within the map's `fogEnd` |
| pooled | a body — no mesh since `BABYLON_EXIT.md` X4.1d: our renderer draws it, by this class's verdict (`drawsBody`) | never a candidate; DRAWN while its switch is on and the size gate passes it |
| loose | everything else in the scene | **always** |

**What our renderer draws was most of the blocked class** (X3.3c), then the
landform too (X3.5) and the emissive palette (X3.6e) — a TAKEN class, never
offered (`setTaken`) — **and since X3.7b it is no candidate because it is no
mesh**: the walk this section exists to shorten sees the glazing and the
fires of the world, and nothing else of it. The reach and the size gate
still decide ours, as numbers handed to the cull (`reachGate`) with the box
of its block's cell (`reachBoxOf`, by the block), so who draws a block
changes and never whether it is drawn — but for the
reach's HYSTERESIS, which is the candidate walk's alone: a cell stays on
until `culling.hysteresis` (12 m) past the reach, and the GPU cull tests the
reach exactly every frame. So a mesh Babylon still drew inside that band
stood there without our walls around it, which ours had already
dropped; X3.6e measured it on two rows of the bank, a lit window drawn
fog-dark past the reach on Babylon's side where ours drops window and wall
together.

**Most of the first win was the hidden class, and it was exact rather than a
trade.** A collider proxy could not draw — `MapBuilder.boxMesh` set
`isVisible = false` and nothing turned one back on — so leaving it out could not
move a pixel, and on the 900/300 proving ground **6,349 of 9,019 scene meshes
were collider boxes** the walk was paying full price for and rejecting on
`isVisible` after it had already done everything expensive. X5.3e stopped
making them, so the walk never meets one.

**The landform is deliberately loose.** A structure past the fog wall draws
exactly `fogColor` and stands in front of ground that draws exactly `fogColor`,
so dropping it is invisible. The terrain, the roads and the rim are what the SKY
is behind, and `SkySpec.horizonColor` is only required to sit CLOSE to the fog —
a hole cut in the rim is a hole onto a gradient, and the further up the sky the
less it is fogColor. They carry no `metadata.block`, which is what makes that
mechanical rather than a rule anyone has to remember. **Our renderer keeps the
answer** since it took them (X3.5): it measures their reach to a box every
point is inside (`reachBoxOf`), so the fog never cuts them on either side.

**The pooled class is the ONE whose switch is not a distance, and it exists
because a ROSTER is the one thing on a map a layout may triple.**
`MapLayout.perTeam` is 8 on four maps and 24 on Sarab, so a rig pool is 336
nodes — twenty meshes and a root apiece — or **1,008**, and every one of them
was offered to the walk whether the
body was in the round or not — a bot past `bodyDrawDistance`, a bot benched for
a human, a bot crewing a tank, and — while the offline page still kept a
`BattleView` pool of its own beside the roster (until `BABYLON_EXIT.md` X2.5c
C4) — the whole of that pool on a netplay round, built and never enabled at
all.
`Game.installBodyPools` files them and `WorldCulling.update` polls each
body's switch (`SoldierRig.enabled`, through `SoldierModel.pooledBody`) once a
frame — 48 property reads against the 1,008 nodes a rebuild answered for —
and until X4.1d marked the list dirty on a transition; since then a body is
no candidate at all (no mesh), and the poll only decides what `drawsBody`
answers, the list never rebuilt for it.

**The roster is not the only rig filed, and the other is the one the player
looks at.** `buildSoldier` has exactly two callers — `NetSoldier` and
`DeathCam`, which builds the stand-in body the player watches their own death
over (it had a third, the offline page's own rig, until X2.5c C4) — and for a
long time only the ROSTERS were handed over. The death cam's was loose, four
metres from the camera, and what that cost is under the size gate below. It is
filed on the same terms the roster is (`pooledBody`), and `DeathCam` switches
it by the same `setRigEnabled` a roster writes.
**`installBodyPools` therefore runs AFTER `applyPlayerTeam` in
`buildRound`** — that is the one call that can DROP a rig and build another,
on a change of side, and filing before it would file the old stand-in, which
nothing switches on again, and never the new one: since X4.1d a rig not filed
is not drawn, so the player's own death would draw no body for the rest of the
round.

**It was filed MESH BY MESH and never by ancestry, and that was load-bearing
rather than incidental**: while the joints were nodes, `RagdollSystem`
reparented a corpse's onto Havok proxy nodes, so a ragdolling body's meshes
were not descendants of `rig.root`, and a class asking "is this mesh under an
enabled root" would have dropped every falling corpse. Since X4.1d there is
no mesh to file: a body is gated by its own switch and measure, and drawn by
our renderer off its joints (above, "The bodies, ours").

Measured on Sarab, 24 a side, the fight held so both arms saw one scene, three
interleaved blocks each against an A-vs-A control spanning 13.48-13.75 ms:
**candidates 2,299 → 1,690 (−26.5%), the mesh walk 2.75 → 2.42 ms (−11.9%), the
frame 14.24 → 13.62 ms (−4.4%), 70.2 → 73.4 fps.** Hollowmere at 8 a side is
vsync-capped so its frame cannot show it, and its walk still goes 1.05 → 0.92 ms
with candidates 1,178 → 905. **Draw calls and active meshes are identical in
every block of both**, which is the shape of this lever: it takes the WALK and
never the draw, because a disabled mesh was going to be rejected anyway — and a
staged A/B/A with half the roster in frame came back inside its own control
(27-34/255 worst against a 33/255 control, mean 0.001-0.003).

**Nothing pooled is loose any more.** The sparks, the dust discs, the scorch
and the blobs were until `BABYLON_EXIT.md` X4.6e, their idle meshes kept out of
the list by `offer`; the hulls until X4.2b, the tracers, the marks, the brass
and the thrown and laid bodies until X4.4b, and the blast's billows, the shards
and the rubble until X4.4c. None is a mesh now, and the size gate reaches each
through `keepsSphere` ("The hulls, ours", "The pools, ours", "The back-to-front
run").

**Nothing pooled may ever be block-keyed.** They are loose or pooled because
they MOVE, and this is precisely why `scene.freezeActiveMeshes()` is a bug in
this game and this is not.

**The three numbers in `CONFIG.graphics.culling` are all margins and none of
them is the reach.** The reach is the map's own `fogEnd`; `pad`, `step` and
`hysteresis` decide how much slack rides around it so the answer is never late
and never thrashes. A map whose `fogEnd` is past its own diagonal — Coldharbour, and
the proving ground on purpose — culls nothing by distance and gets the hidden
half alone; Harrowmead's 520 falls just short of its 566 m diagonal, so only
its far corners are culled.

**And it is `fogEnd` and never `EnvironmentSpec.bodyDrawDistance`, which is the
one other distance a map may state about drawing.** They are not two spellings
of one idea. The block cull is EXACT because a structure past the fog draws
`fogColor` in front of ground that draws `fogColor`, so dropping it cannot move
a pixel — a claim that is true of the fog and of nothing shorter. A body dropped
inside the fog genuinely disappears, and a map states `bodyDrawDistance` having
decided that a soldier two pixels tall is worth less than fourteen merged meshes
of draw (the price while Babylon drew rigs; since X4.1d a body is an instance
of its kit, and what the field saves is its vertices and its compose). Measured on the proving ground with the roster in view, **65% of the
frame's active meshes were rigs** (`ENGINE_UPGRADE.md` S8) — so what that field
removes is large, and it is removed from the same walk this table governs while
leaving the table alone.

**A cell's bounds are its SURFACES' and not the block's nominal square.** The key
is a name, not an alignment claim: terrain patches are cut on the heightfield's
grid lines rather than on `BLOCK_SIZE` seams, and a merged block's geometry can
hang over its own seam. Measuring what is there cannot be wrong in the direction
that matters. **They are read off each surface's RECORD** (`SurfaceRecord.
bounds`, `boundsOf`, taken off its arrays before they are released — X3.7a),
which is Babylon's bounding info computed step for step under the part's own
world matrix, so a cell's BOX needs no mesh to be grown — and since X3.7b
every record filed under a block grows its cell, mesh or none, while only
Babylon's block-keyed meshes (the glazing, and until X4.4d the fires) are filed into it
as candidates. `npm run merge:hash` compares every visual's record bounds
with its mesh's bounding info, bit for bit, on every run (`bounds≠mesh`),
the transformed path included (the map editor's build's until X5.3c,
`scripts/bounds-check.mjs`'s since). **And the cull REFUSES a
build whose own contract is broken** — a visual no record names, or two do,
a block-keyed mesh that is no map visual: `setMap` files nothing and hands
back the reason, which `Game.installMap` spends on `worldFailed` rather than
an uncaught throw.

**The candidate list WAS `scene.meshes` MINUS things, in scene ORDER, and the
order was measured rather than assumed** — history since `BABYLON_EXIT.md`
X5.4f, which retired the list with the mesh walk: what a cell decides now is
read back by the block (`offersBlock`) and handed to our renderer's culls as
numbers (`reachGate`, `reachBoxOf`), and no order of meshes reaches anything.
The argument, as it stood: a list assembled as loose-then-cells
holds exactly the same meshes and hands them over differently, and the order
reaches the picture: `_activeMeshes` is what the glow's mask is built from
and what the transparent queue's distance sort breaks ties by, and neither is
exact in eight bits. Two of Hollowmere's four banked vantages moved by 0.0004
and 0.0012 mean/255 that way. In scene order fourteen of the fifteen banked
vantages come back to four decimal places.

### The size gate: what is too small to be worth drawing

`WorldCulling.offer` runs once a frame and decides this frame's gate: its
scale for our renderer's GPU cull (`reachGate`), each pooled body's verdict
and fade (`drawsBody`, `bodyFade`), and the arithmetic a draw asks of its own
sphere (`keepsSphere`, `keepsDetail`). Until `BABYLON_EXIT.md` X5.4f it also
dropped two kinds of CANDIDATE from Babylon's list: anything switched off —
`!isVisible` or `!isEnabled()`, the two rejections `_evaluateActiveMeshes`
makes anyway, made before the expensive part rather than after — and anything
too SMALL to see. The list is gone; the second rejection is what survives, and
it is this section's subject.

**The threshold is a size on the SCREEN, not a distance in the world.**
`CONFIG.graphics.culling.minPixels` is the projected DIAMETER of a mesh's
bounding sphere, in pixels: `2r / dist * (renderHeight * scalingLevel / fov)`.
One number is therefore right at every resolution and every field of view, and
it tightens by itself when a sight goes up, because narrowing the FOV is exactly
what makes a far thing bigger. It is compared SQUARED — a `sqrt` per candidate
measured as a net LOSS at the thresholds that drop little. A mesh filed in a
cell was measured off its RECORD's sphere (the cell's own source, the same bits);
everything else — a loose mesh, a pool's root — off its own bounding info. No
candidate is left (X5.4f): a draw of our renderer's hands the gate the sphere
it composes this frame (`keepsSphere`), a pooled body its own measure.

**The scaling level in that formula is what makes the pixel a fixed unit, and
without it the gate was a different gate on every rung of the render-scale
setting.** `getRenderHeight` is the BACKING STORE, and the backing store is
precisely what `Game.applyRenderScale` moves — so a threshold stated in its
pixels says one thing at `renderScale` 1 and another at 0.5, where a 3 px gate
drops everything under **6 CSS px** — twice the threshold it was tuned at, on
the rung a weak machine is most likely to be sitting at, and visible as a hull
holding off until half the range the measurement below chose. It fails the other way just as
quietly — anything that oversamples the CSS grid (a display past 2x, where the
ladder has no rung near `1 / dpr` and the default lands at 1.5x; the ladder's
rungs above 1, which supersample) shrinks the gate instead and hands back
the saving the table below is the whole argument for: 3 px is -0.51 ms and 2 px
is only -0.11.

Multiplying by the level converts back to CSS pixels, and it is the whole of the
correction because `devicePixelRatio` is already inside the level —
`applyRenderScale` builds it as `1 / (dpr * renderScale)`, so reading the ratio
again here would square it. The level is **1 at every default install**
(`defaultRenderScale` picks the rung nearest `1 / dpr` for exactly that reason),
so this is arithmetically the shipped gate on the machine FINDINGS 39 measured
and on a fresh install of any density; it moves only once a player has moved the
slider. The glow's blur kernel is the other number stated in backing-store
pixels and takes the same factor — see `GlowPass.kernelTexels`.

**What it is FOR is geometry with no level of detail of its own.** Three of the
four big populations on a 1500 m map are already governed: a body by
`bodyDrawDistance`, a merged block by the cull cells, the terrain by the
frustum. A VEHICLE is governed by nothing — every hull draws every part at any
range, and on Cinderhaven that means a 16 cm helicopter antenna and a 14 cm gun
ring at 1.4 km. Shipped at 3 px it is worth **-0.51 ms a frame** there, and
close to nothing on the small maps, which is the honest shape of it. (Since
`BABYLON_EXIT.md` X4.2b a hull's parts are SEGMENTS our renderer draws, gated
one by one through `WorldCulling.keepsSphere` exactly as their meshes were,
and since X4.2c a far hull draws without its model's DETAIL segments — a tier
asked of the whole hull's measure on this arithmetic at its own threshold,
`hullDetail`, on top of the per-segment gate: "The hulls, ours".) **The
bullet marks LEFT the gate's candidate list at X4.4b and kept its verdict**: a
mark is cel, so never exempt, and our renderer's drawing asks `keepsSphere`
of each standing mark's frozen sphere — the sphere `freezeWorldMatrix` left
on its mesh, so exactly the marks the gate dropped are dropped
(`fx-marks-far` banks the edge: 14 of 30 under it) — and of every cel part
of a thrown or laid body and of the brass, on its sphere composed this
frame ("The pools, ours"). **The shards and the rubble left it at X4.4c**,
and since the commit after it each is asked `keepsSphere` of its sphere
composed this frame (`poseView`) — Babylon's latch on their stale bounds
dropped on purpose (the owner's decision of 2026-11-01). A billow was
emissive, and exempt, and is still never gated.

**A BODY is measured once and drops WHOLE; two classes are exempt outright,
and each of the three is what it is because a picture said so rather than
because it seemed wise.**

- **A pooled body — measured off its ROOT, not its meshes.** A per-mesh size
  test is not a level of detail, it is a dismemberment: the first run dropped
  `bot-head-m` x16 and `bot-legL` x16 while keeping the torsos. So a pool was
  EXEMPT outright for a milestone, on the grounds that a body is already taken
  off whole by `bodyDrawDistanceOf`. It is now gated instead, once per body,
  off the body's own measure (`PooledBody.measure`: the sphere of the 1.8 m
  capsule the rig root was a mesh of until `BABYLON_EXIT.md` X4.1a, now
  composed off the root joint, `rigJoints.measureBody`, and checked bit for
  bit against Babylon's sphere of that capsule) — one question, one answer,
  for every segment of the body, so the dismemberment cannot occur and the
  body can still be dropped. Since `BABYLON_EXIT.md` X4.1d the answer is read
  by our renderer's drawing rather than by Babylon's walk (`drawsBody`). This
  file still does not have to learn what a soldier is.

  **That makes it a second `bodyDrawDistance` stated in SCREEN space**, which
  is why it needs no per-map number and loosens by itself when a sight goes
  up. A rig root is ~2 m across, so measured on Coldharbour at the shipped
  3 px a body drops at **810 m on a 1080-tall viewport and 290 m on a
  384-tall one**. That map's own body distance is 480 m, so this changes
  **nothing at all on a desktop** — the candidate list hashes identical before
  and after — and takes half the roster out of the list on a phone. 5 px is
  490/180 m and 6 px is 410/150. **Since `BABYLON_EXIT.md` X4.1e the drop is
  the END of a fade** (from `bodyFade.size` times the gate down to it, a
  screen door — "The bodies, ours"), so on a phone a body thins out over
  ~190-290 m on Coldharbour rather than popping out in clear air.

  **A body's own EMISSIVE goes with the body**, which was the one place this
  class and the next one met. A visor is the only emissive on a rig, and an
  exemption would leave a pair of eyes hanging in the air where the soldier
  was; `gateOf` filed the pool first for exactly that reason, and since X4.1d
  the visor is a SEGMENT of the body our renderer draws, so it cannot be
  anything but the body's.

  **The measure is composed FRESH every frame, and without that the drop
  LATCHES** (while the root was a mesh, its world matrix was FORCED before it
  was measured, for this reason) — this is the paragraph below, met head on rather than
  survived. A rig root is invisible, so `offer` has always dropped it on the
  `isVisible` line and the walk has never computed it; it was refreshed only
  incidentally, as the PARENT of a child that was itself a candidate, and
  gating the children cuts that thread. Measured with the force removed: a
  body walked out to 600 m and back came home **0 of 15 meshes offered at
  40 m** and stayed that way for the life of the round. With it, 15 of 15.
  One forced compose per body per frame — 48 on the densest map in the tree —
  and it makes the reading this frame's rather than last frame's as well.

  **This class is only worth what the LIST of pooled bodies is worth, and the
  death cam's rig was missing from it.** A rig `setPools` has never been handed
  is gated MESH BY MESH, which is not a body dropped early but the
  dismemberment itself — so the filing is what makes every paragraph above
  true, and it is the first thing to check when a body comes apart. The symptom
  was the player's own corpse ragdolling with its head gone, most of the time,
  on every map — and it was NOT the distance the gate is about. Nothing had
  ever drawn that rig, so its meshes' world bounding spheres were still sitting
  at the world ORIGIN, and the gate measured every part of the corpse from the
  middle of the map instead of from four metres away.

  **The figures are the PRE-PALETTE rig's**, taken while a segment still split
  once per colour and a rig was twenty-one meshes — they are what the failure
  looked like rather than what it would look like today. Measured on Hollowmere
  with a death at 146 m from the origin, twelve of the twenty rig meshes were
  dropped on the first frame and **six never came back**: two of the head's
  four merged parts, one arm each side and one part of each leg. On Harrowmead
  at 219 m it was **twelve**, including all four head parts and all six leg
  parts. It is the small parts that go, and a head was four of them because the
  merge was per COLOUR; what survived was whatever is big enough to pass at
  that range — the torso, the rifle, and the visor, which was emissive and so
  exempt in its own right at the time, where `gateOf` now files it with the
  body. Filing the rig fixes it at the root: 0 of 20 dropped on both maps.
- **Anything emissive.** The glow carries a sub-pixel emitter far past its own
  geometry, and this game's biggest map is a harbour town at night. The test is
  exact rather than a guess at a name: only a light source carries an
  `emissiveColor` — `CelMaterialFactory.getEmissive`'s unlit key (an unlit
  `StandardMaterial` until X6.1c), or the fire's `FlameMaterial`, whose one is
  the bloom's colour (worn by no mesh since X5.3c deleted the map editor's build, whose fires
  alone wore it from X4.4d; every fire is our renderer's, which no size gate
  drops either) — and every lit surface's cel key carries null (a plain
  `ShaderMaterial`, with no such property to read at all, until X6.1c). **Our GPU cull keeps the same exemption** for
  the one emissive it culls, the palette the main pass and the glow's mask
  draw through the main view (`PASS_GLOW`, X3.6d, X3.6e): a cluster carrying
  that bit is never size-gated, and `?cullcheck`'s probe and replay skip it
  the same way.
- **The viewmodel, by being no candidate at all** —
  the weapon's opaque parts since `BABYLON_EXIT.md` X4.3c and its glass and
  card since X4.3d (no Babylon mesh is made of any, "The weapon, ours"), all
  drawn at every size; until X4.3d the test exempted anything outside
  rendering group 0, which by then held the glass alone. This is the
  one that was found the expensive way. `offer` ran inside `Game.tick`, BEFORE
  `scene.render()` baked world matrices, and the viewmodel hangs off the camera
  — so the rifle's world bounding sphere is still sitting at the ORIGIN when
  this reads it. Asked how big it was, the gun answered **1.8 px at 726 m**,
  which is the distance from the world origin to the player, and the gate
  deleted the weapon out of his hands. (Since `BABYLON_EXIT.md` X4.3b the
  viewmodel's matrices are handed over by `ViewModel.drawView`, also AFTER the
  cull, so what `offer` reads is the last frame's bounds — still not a size
  worth gating.) Group 0 is where the world is; everything above it is drawn
  against the eye and has no business being distance-gated.

**A WRONG DROP LATCHES, which is why both of the failures above were total
rather than intermittent.** Babylon computed a mesh's world matrix inside
`_evaluateActiveMeshes` and only for CANDIDATES, and `_afterComputeWorldMatrix`
was what refreshed the world bounding sphere this gate read. So a mesh dropped
on stale bounds is never given the matrix that would correct them, and it goes
on being dropped for as long as it lives. Nothing else writes them: a rig's
drawn meshes are not touched by `resetSoldierPose`, by `animateSoldier`, or by
`RagdollSystem`, which computes JOINTS. **Read a mesh's world bounds here as
LAST FRAME's at best and as never-computed at worst**, and exempt anything whose
bounds this pass could be the first to need.

**`bank.mjs` cannot see any of this.** `placeVantage` disables the bots and
hides the zones, so the banked vantages hold no BODY — none of what the
latch above touches — and the broken version came back byte-identical on all
21. (Since `BABYLON_EXIT.md` X4.4a the bank does hold the size gate's edge on
one pool, `fx-marks-far`'s bullet marks, raised fresh every row; a stale
bound that latches is still invisible to it — but the pools' latch was
taken out rather than banked, and `fx-brass-far` and its two siblings, and
`fx-shards-far` for the debris, bank pieces far enough from the origin that
it would have dropped them.) The test
that works is a screenshot pair in a live round at one frozen camera, with a
CONTROL pair under the same condition so the noise floor is measured: fixed, the
lever reads mean **0.066/255** against a control of 0.037. See `VERIFYING.md`
and `FINDINGS.md` 39, which also carries the two larger levers this deliberately
does not take, both being look decisions rather than bugs.

### What `offer`'s switched-off rejection is worth

Paired and alternating inside one page, uncapped, at 3432x1432 with a real
roster — `eligible` handed straight to Babylon against the shipped `offer`:

| map | fps, no offer -> offer | per rep |
| --- | --- | --- |
| sarab | 143.2 -> 168.3 — **+17.6%** | +4.3, +6.0, +6.6, +27.9, +18.7, +33.5 |
| cinderhaven | 111.8 -> 116.9 — **+4.6%** | +3.1, +5.1, +5.2, -4.9, +5.8, +13.8 |

Candidates halve (sarab 1,657 -> 877, cinderhaven 1,744 -> 969) with the active
count unchanged, which is the proof nothing that draws was dropped. **The gain
is smallest when the round is busiest** — the reps at ~800 active meshes read
+3 to +6.6% and the thin ones read +18 to +33 — so a crowded fight is where to
quote it from, not the mean.

`meshWalk` itself moves much less than the list does (sarab 1.82 -> 1.67 ms,
cinderhaven 2.09 -> 2.07) while the frame rate moves more, so the saving is not
all in the counter this finding is named after. Not chased.

## Rendering constraints that look like bugs if you undo them

- **No image-processing pass stands anywhere** — Babylon's re-gammas the cel shader's
  display-ready colours and washes the palette out. `Game` held
  `scene.imageProcessingConfiguration.isEnabled` false (`DefaultRenderingPipeline`'s
  `imageProcessingEnabled = false` until X5.2c2 deleted the pipeline) until X6.1h deleted
  the scene; only a Babylon material read it, and none had drawn since X5.3c. That is
  also why the vignette/grain/aberration/damage flash grade is
  hand-written (`src/shaders/PaperGrain.ts`).
- **The grade's colour is a VIBRANCE and a LUMINANCE curve, never a saturation or a
  per-channel curve** (`CONFIG.graphics.vivid`, `contrast`, each restatable per map
  through `EnvironmentSpec.grade`). The vibrance scales its push by how much colour a
  pixel lacks, so a team's armband — already at the gamut's edge, and the thing a
  body three pixels wide is told apart by — cannot clip into another hue; the curve
  is one scale on all three channels, so it moves value and never hue, and it fades
  out under a quarter of full luminance so a night map's shadows are left where the
  lighting put them. **A colour the push takes past 1 is scaled back whole**, never
  left for the write to clip a channel at a time. **And the curve turns about mid
  grey**, so on a map with no tone above it the shipped number only darkens:
  Hollowmere states a NEGATIVE one, which opens the same tones (its median luminance
  at the lanterns 46 -> 62 of 255). Both ride the grade setting, so a player who turns the grain off
  turns them off with it, and the menu's photographs are taken through the same pass,
  so a change here owes `npm run shots`.
- **A map states the colour of its SHADE and of its GLOW** (`EnvironmentSpec.grade`'s
  `shade` and `glow`, spent in `wgsl/paperGrain.ts` after the curve). A shadow is lit by
  the sky and a sunlit face by the sun, so on a warm map the two are different hues;
  a shade that is only the key with the light taken out is brown under a gold sun, and
  at eye level it was most of the frame — half of a Harrowmead meadow under 33 of 255.
  Four rules hold it: a tint has its own brightness divided out, so it moves hue and
  `open` alone moves value; **the pen stays black**, `open` fading in from nothing
  over the darkest twentieth; **it is gone by the fog** (`setGrade` is handed
  `fogEnd`), or the far ground would lift off the sky it is meant to melt into; and
  **the held weapon takes no shade**, being black metal that a violet one turns to
  plastic. **It is the finish and not the light**: most of what a shadow gained is
  `ambientColor` and `skyLightColor`, which a player with the grade off still sees.
  Both are 0.03 ms of `gpu.frame` at 3840x2160.
- **A change to a map's light is judged by whether a body can still be SEEN in it.**
  Measured when the seven were last set, as the Lab distance between a soldier's pixels
  and what is behind them, two a side at 15 and 40 m in four eye-level views a map: a
  median of 12.3 before and 15.0 after over 100 bodies, those under 5 from 6 to 2.
- **Chromatic aberration is 0 on every map, and there is no small amount of it.**
  The pass reads its input NEAREST, so a part of under a pixel is one whole pixel of
  hard red against hard cyan, and a larger one draws a night map's lamp post three
  times. The dial stands (`EnvironmentSpec.grade.aberration`); nothing states it.
- **The frame is 8 bits a channel and an HDR one was measured and not built.** With
  the frame's target at `rgba16float`, five maps at three vantages each held at most
  0.01% of their pixels above 1: the cel shader, the fog and the sky are all AUTHORED
  inside the range, so a wider target is twice the memory for the same picture. What
  clipped was pushed past 1 by the grade's own vibrance (above), and is fixed there.
- **Render scales above 1 are the anti-aliasing for what FXAA cannot see**
  (`CONFIG.graphics.renderScales`): a blade of grass, a ledge's underside or a
  shadow narrower than a pixel is not a jagged edge but a missing one, there on some
  pixels and gone on the next, and only more samples find it. Coldharbour's panel
  joints read as an ink fault and as a shadow-map fault before the frame was looked at
  with every pass off: 4096 shadow maps moved the dashes to the next thinner thing.
  `gpu.frame` on the RTX box, at 1, 1.5 and 2: Harrowmead's grass 2.1, 3.5 and 5.5 ms
  at 1080p and 3.7, 7.1 and 12.2 ms at 3440x1440; Coldharbour 2.2, 3.7 and 5.9 ms at
  1080p. A rung falls to the highest whose longest side fits a WebGPU texture, and a
  finger for a pointer is never offered one above 1 (`renderScaleThatFits`,
  `core/settings.ts`): a phone that lost its device to one would reload into it.
- **A team's colour is WORN, not merely drawn.** `CONFIG.teams[].color` paints a
  soldier's pauldrons, bandolier and helmet band as well as the deploy map's
  markers, so it has to stay saturated enough to read at three pixels through
  fog — a dull tone is only dull on a screen, and is no marking at all on a
  body. `SoldierModel`'s `KITS` owns the rest, and the two sides are told apart
  three ways on purpose, each covering where the last fails: **hue** (the only
  one that survives a body three pixels wide), **accent** (that team colour,
  placed so some of it faces every direction), and **silhouette** (a helmet
  shape per side, which is what is left when there is no colour at all).
- **The bullet mark pool is the one whose slots outlive the shot**
  (`systems/BulletMarks.ts`): it is the one impact effect that is CEL-LIT
  rather than `getEmissive` — since X4.4b by no material at all but OUR cel
  program, under a palette recipe of the marks' own
  (`CelMaterialFactory.poolCelRecipe` over `MARK_PAINTS`, at
  `MARK_DEPTH_UNITS`) — because a hole still there a minute later has to be lit
  by the same map the wall is, which also puts it inside `WorldCulling`'s size
  gate (its frozen sphere, `Game.drawMarks`); and it is stood on the STATIC
  world only, a hull answering "hard" like any other box while being the one
  solid thing in the game that drives away from where it was shot.
- Glow is an emissive MASK blurred and added to the frame (`src/shaders/GlowPass.ts`),
  keyed off emissive colour and deliberately not threshold bloom —
  bright-but-not-emissive surfaces must stay crisp.
- **The pass OWNS its target, its clear, its depth and its place in the frame**,
  and every Babylon call in it was public API. It replaced a `GlowLayer` with
  `GlowDepth` bolted on from outside, which overrode all four of those through
  three Babylon internals and re-applied the overrides every frame because the
  layer kept putting its own back.
- **Its occlusion is the MAIN pass's depth buffer, not a second drawing of the
  world.** The mask is drawn from the end of the draw phase, where the depth is
  final, into a colour-only target sharing the frame's depth, and its render list
  is the emissive meshes alone. The stock layer redrew every visible mesh in opaque
  black solely so its own buffer would depth-occlude; not doing that is worth ~20%
  of the frame on the three big maps ("What it measured when it landed", below),
  and the occlusion is exact
  rather than approximate. **The mask writes NO depth**: every surface drawn into
  it wrote its own in the main pass, so an LEQUAL test is the whole of the
  occlusion, and a blended surface that wrote none there must not start writing
  one into the buffer the ink and the blur read. **Every draw in it is OURS**
  since X5.3c (the palette, the visors, the pieces, the billows, the fires, the
  sparks, the weapon), and since X5.4e so is the PASS (`Renderer.recordGlowMask`,
  into `FrameTargets.mask`): nothing of Babylon's draws there or opens it.
- **The mask is SIZED AND DRAWN IN ONE FUNCTION** (`GlowPass.render`), which is
  the whole of the resize rule. It reads the size of the depth it is about to
  borrow (the frame's, `FrameTargets.depth`), resizes the glow's six to it, and
  asks for the pass, which attaches that depth as it stands. The layer's texture
  and that depth resized on different schedules, and one frame per
  `engine.resize()` was encoded with a colour attachment at one size and a depth
  at another and rejected whole — a dragged window lost one frame in two.
  **One failure to remember** because it is silent: the mask's clear must be
  COLOUR ONLY — its depth LOADED — or the borrowed depth is wiped and every lamp
  blooms through its wall. (While the pass was Babylon's, until
  `BABYLON_EXIT.md` X5.4e, there was a second: its `renderList` had to be `null`
  rather than the empty array a target is born with, or `getCustomRenderList`
  was handed nothing and the mask was black with no error anywhere; and the
  share was re-made whenever either end of it moved, a share being a relation
  between two targets.)
- **The mask was drawn with an OVERRIDE material, not the mesh's own, and every
  draw of ours keeps its rule.** A glowing surface's unlit colour is faded by
  `EmissiveFog` toward the FOG colour, and a bloom of the fog colour is a pale
  haze round every far lamp on a bright map. So each draw into the mask takes its
  colour from `Game.bloomColour` (the rules the comments call `GlowRules`), which
  fades toward black by the distance that draw measured, and asks
  `Game.glowAdmits` (the kit screen's stage-only test) — so nothing excludes a
  surface by hand. Babylon's mesh path — the small WGSL override material
  (`glowMask*`, variants for an emissive texture, an opacity texture and
  blending), `SelfMasking` (the fire's twin, `FlameMaterial.glowMask`) and the
  per-mesh `noGlow` read — drew nothing in a round after the Phase 4 gate and
  nothing at all after X5.3c, and went at `BABYLON_EXIT.md` X5.3d (row "X5.3,
  the collider meshes", its scope note); every fire draws its mask by OUR program's twin
  (`render/FlameDraw.ts`), after the billows'.
- **The emissive PALETTE is OUR renderer's, in the main pass and its share of
  the mask, in every round** (`render/WorldBlocks.ts`, `render/WorldGlow.ts`,
  `BABYLON_EXIT.md` X3.6d, X3.6e, X3.7b; "The palette, ours", under "The
  glow: what the depth share replaced", below), and no mesh is made
  of it. **The mask's pass is ours** (`Renderer.recordGlowMask`, X5.4e): the
  palette draws FIRST in it, right after its clear (until X5.4e INTO
  `GlowPass`' pass, as it opened: `onMaskOpenObservable`, from inside the clear), and
  no Babylon draw of the palette is left (X3.7c deleted its stages and its
  mask twin: the map editor's build never merged its blocks, so never wore
  it either). **`noGlow` is read PER SURFACE, at the
  TAKE** (as `noShadowCaster` is): a palette surface marked so is drawn in
  the main pass and kept out of the mask alone, in a palette group of its
  own. **A palette surface the handover cannot hold is REFUSED** (until
  X3.7b it sent the map's whole palette, main pass and mask, to Babylon, and
  so did a single `noGlow`).
- **The blur is off the backing store.** The mask stays full resolution because
  depth sharing needs it and the ink reads it as its emissive mask, but the blur
  starts from a half-resolution downsample: Babylon's own `kernelBlur`, across and
  down at half resolution and again at quarter, the two summed, scaled by
  `glowIntensity`, clamped to 1 and added to the frame — the layer's look at the
  size its kernel was tuned at.
- **The blur and the box filter are OUR draws, ported as compiled** (`BABYLON_EXIT.md`
  X5.2b: `render/GlowBlur.ts`, its modules `shaders/wgsl/glowBlur.ts`), in the
  passes of our own on the glow's targets since X5.4e (`Renderer.glowBlurPass`,
  `FrameTargets`; "Our renderer's frame", above).
  **The blur's TEXT is a function of its kernel**: Babylon's `ThinBlurPostProcess`
  rounds the ideal width to the nearest odd one whose half is even
  (`_nearestBestKernel`), computes a sigma-1/3 Gaussian over it, pairs the taps for
  bilinear sampling, prints each offset and weight with `toFixed(8)` as a constant,
  and gives the first `maxInterStageShaderVariables - 2` taps a varying each and the
  rest a dependent read off the centre — so `glowBlurModules` does that arithmetic in
  float64 and writes the processor's output character for character, every module
  the parent's device was handed reproduced (ten kernels, both pages). The position
  arrives as Babylon fed it, a `float32x2` attribute off its quad
  (`PipelineSpec.vertexBuffers`), the pipelines are laid out as Babylon's (group 0
  empty, the source, its sampler, `Internals` and the pass's `LeftOver` in group 1),
  the source is read through its own view (`FrameTarget.view`, the one view
  `FrameTargets` makes of each target, as Babylon's hardware texture viewed it)
  and the glow's one sampler (`TextureMaker`'s, made to the descriptor Babylon's
  cache made for a bilinear render target: anisotropy 4, clamped) — through
  Babylon's own view and sampler (`FrameHost.bind`, deleted) until X5.4e made
  the targets ours — and each of the five passes has a `LeftOver` of its own, as
  Babylon's owner-keyed slots gave each draw context one. **Every rung at every
  render scale is declared at construction** (`glowKernels`, on the round's list as
  "the glow's blur"), so a Glow or Render Scale setting changed in play compiles
  nothing; a device-pixel-ratio change declares the new ratio's kernels from
  `Game.applyRenderScale` (up to ten new widths), the one exception to the
  seal. The blur is skipped while they compile — no bloom for ~3 frames, where
  Babylon compiled them synchronously and drew it: a live difference the owner
  accepted on 2026-11-08 ("Our renderer's frame", above, says what it costs,
  and the same of a ratio changed in the menu). The kernel is
  `glowKernel / (2 * level)` texels of the half target, read before every blur
  from the scaling level, so the render-scale setting cannot change the
  bloom's size on screen: `devicePixelRatio` is already inside the level, and the
  level is 1 at every default install.
- **The Glow setting moves where the blur STARTS, never how far it reaches**
  (`Settings.glow`, `CONFIG.graphics.glowTiers`). Because the kernel is stated
  in CSS pixels, a dense panel pays for it in texels: a phone at dpr 2.8 and
  render scale 0.75 runs a 57-wide kernel, 29 taps a pass. `high` is the
  paragraph above, unchanged, and a coarse pointer starts on `low`
  (`defaultGlowQuality`). `low` blurs at a quarter and an eighth, and the
  kernel is `glowKernel / (4 * level)`, so it is half the taps on a quarter of
  the pixels, with the same reach and a softer bloom. **It owes a box downsample
  first, and that pass is not optional**: the first blur reads the
  full-resolution mask with taps spaced in texels of its OWN target. At half
  resolution that already touches about half the mask's pixels, and at quarter
  it would touch an eighth, so a one-pixel tracer or reticle line would flicker
  as it crossed between taps. `glowDown` reads every mask pixel once (four
  bilinear taps on 2x2 corners) into a quarter-resolution target, and the
  first blur reads that instead. There is no `off` rung: the MASK is also the
  ink's emissive mask, so it is drawn whatever the setting says.
- **The compose comes straight after the ink**, and that is a LOOK
  decision: a bloom lies over the ink lines round its lamp rather than under them,
  and FXAA, the shafts and the grade treat it as part of the picture. Against the
  old order the banked frames move only on edges under a bloom (a halo is no
  longer darkened by the line through it) — up to 0.26 mean/255 on the vantages
  with the sun or lamps in frame, and ~0.01 on the moon and the kit screen.
- **…and it is the ink's LAST LINE rather than a pass of its own.** It reads
  one pixel of the frame and two bilinear taps, so as a post-process it was a
  whole-frame write and read for three fetches — on a phone's tile-based GPU, the
  full backing store through memory and back (`FINDINGS.md` 5 and 13). Its text
  is the ink's compiled module's `glowAt` (`shaders/wgsl/celInk.ts`, X5.2d: the
  snippet `GlowPass` spliced into the ink's source until then, as Babylon's
  processor compiled it), after the ink's own `mix`, which is the order the
  pass kept; `GlowPass` hands the ink's stage what it adds (`composeNear`,
  `composeWide`, `composeIntensity`).
  The inked pixel is no longer rounded to 8 bits before the bloom is added, which
  is under half a step: the committed vantages of Harrowmead, Coldharbour and
  Hollowmere diffed against the two-pass build inside the A-vs-A floor.
- Flat shading is recovered in the fragment shader from screen-space derivatives of
  where the pixel is from the eye (`vFromEye`). Do not call `convertToFlatShadedMesh()`; it would unweld vertices
  on every prop and clone for no visual gain.
- **A sampler a material DECLARES has to be bound, whether or not the variant
  it compiles sampling it.** The cel shader has one `samplers` list for all
  eight variants, so `shadowMap` reaches the bind group layout of every one of
  them — and a layout entry with nothing behind it is not the harmless no-op it
  was on WebGL2, where an unbound sampler read as black and the frame carried
  on. The bind group fails to build and every draw using it is lost.
  The case that found it was the retired `CEL_INK` variant: unlit, binding no
  lights and at first no shadow either, so Hollowmere's two swaying merge groups
  took their ink twins, `Failed to read the 'resource' property from
  'GPUBindGroupEntry'` and a black frame with them. **`CelInk` WAS the pass
  most exposed to this rule** while it was Babylon's — it declared a
  `texture_depth_2d` and bound it from `onApply`, and a frame where that bind
  was missed was a lost draw and no error. Since X5.2d it is a stage of our
  post chain, whose host builds the bind group from the stage's declared
  layout and draws NOTHING in a frame where a binding it declares (the
  frame's depth among them) does not exist yet (`PostChain.draw`).
  **UNIFORMS are the opposite and need no equivalent care**: an unwritten
  uniform in the leftover UBO reads as zeros, which is why the ink still binds
  no point lights.
- **THE INK IS A SCREEN-SPACE PASS AND NOT GEOMETRY, and this bullet used to be
  five.** `shaders/CelInk.ts` runs one full-screen edge over the depth buffer
  the frame has already written; it owns the argument, the mechanism and the
  measurements. What stood here before was the family of rules that existed
  BECAUSE the ink was an inverted hull — a thick box under any walked surface,
  "nothing may be laid ON an inked surface", an emissive detail having to
  protrude past its neighbours' shells, and the reason no road may be inked.
  **Every one of them was a consequence of the hull writing DEPTH**:
  `OutlineRenderer` drew each shell twice, the second pass writing depth with
  colour write off and a negative slope-scaled offset, so once an inked mesh had
  been drawn the buffer held an invisible surface `outlineWidth` in front of it
  across the whole of it, and anything drawn into that gap afterwards failed the
  depth test against nothing. Coldharbour's lane markings were the worked case:
  4 cm of paint under a 5 cm shell, in every list, lit, and not on screen at all.
  **None of it can happen now.** The ink writes no depth, occupies no space and
  wraps nothing; it reads the depth buffer and darkens the colour buffer. The
  geometry those rules produced is still there and still fine — a walked surface
  is a thick box because that is also what a walked surface wants — but nothing
  is being defended against any more, and a new thin deck or a decal laid on a
  wall no longer owes anyone a clearance.
- **What the ink DOES still owe is the fog.** Anything drawn unshaded owes the
  cel shader's `t * t` curve or it hangs in front of the fog wall at full
  strength while the world behind it dissolves. The hull needed a shader-store
  patch (`OutlineFog`, now deleted) to get that per pixel and a per-mesh width
  ramp (`updateOutlineScales`, also gone) to approximate it; `CelInk` has the
  distance in hand and evaluates the curve exactly, over the MAP's own fog band,
  which is why `Game` re-pushes that band on every environment change.
- **The rim highlight is gated off near-level surfaces, and the gate is not
  optional.** On a plane the grazing angle it keys on is nothing but distance from the
  eye — for a floor, `1 - dot(viewDir, n)` is `1 - eyeHeight/dist` — so an ungated rim
  fires on every ground pixel past `eyeHeight / 0.28` (5.5 m standing, 3.75 m crouched)
  and none inside it: a hard-edged disc of un-rimmed floor locked to the camera,
  sliding across the map with the player (measured luminance 0.205 at 5.0 m against
  0.263 at 5.6 m, a 28% step across one circle). The gate is on **tilt**, because
  distance is only the symptom, and it reads the **facet** normal rather than the
  bumped one — off the bumped normal, individual setts flick it on and off. It costs
  the rim on the near-horizontal top faces of a rig, which were never silhouettes.
- **The tilt gate is half the rule, and the other half is the WORLD MARKER.** The
  sentence above is true of every plane, not only the floor: for a wall at
  perpendicular distance `p` from the eye, `dot(viewDir, n)` is `p/dist`, the 0.72
  step is crossed at `dist = 3.57p`, and the locus of that on the wall is a CIRCLE
  of radius `3.43p` about the point nearest the eye. So the same camera-locked disc
  went on being drawn on every large flat WALL: standing 3 m off one put a 10 m
  circle on it, and looking along a building's flank from a hull put the arc halfway
  down the face, sliding with the player and reading as a shadow with nothing casting
  it. **There is no fragment-local test that separates a limb's grazing facet from a
  wall's far corner** — they produce the same `dot()` at the same distance, curvature
  would separate them, and there is none to read because the shading is faceted and a
  normal is constant across a facet by construction. So the second gate is an
  exclusion: `vBaked.y`, the same world marker the variation noise keys on, which is
  1 on baked map geometry and 0 on the rigs, the vehicles, the viewmodel and every
  effect mesh. A rim separates a shape from its background and a merged map block IS
  the background; the world's edges are the **outline ink's** job, which is per-mesh,
  distance-thinned and fog-faded and never needed this. What is left is what the
  bright maps raised `rimIntensity` for: a body, a vehicle or the weapon in your hands
  against haze very nearly its own colour. The tilt gate stays and is not redundant —
  it is what keeps a rig's top faces and a hull's deck out, and it is what has to hold
  if the world is ever given its rim back.
- Rendering group **1 was the viewmodel's, and since `BABYLON_EXIT.md` X4.3d it
  is EMPTY** — no group above 0 holds anything: the weapon (X4.3c), the
  optics' glasses and the kit card (X4.3d) are our renderer's, drawn at the
  END of group 0 ("The weapon, ours", below), where group 1's queues and the
  card's slot were. Its depth clear was switched OFF while it held anything,
  so the frame kept one depth image holding the world and the gun that
  the post chain and the glow's mask both read; drawn at the end of group 0, the gun
  is in that image by construction, and the line that switched the clear off
  went with the group. The kit screen's test is
  stated by the weapon's DRAW, which masks
  its lit parts in every state, while `Game.glowAdmits` answers for the world.
- **The kit screen's backdrop is the one blended surface in the game whose DRAW
  ORDER is load-bearing** (`buildKitBackdrop` in `ViewModel.ts`). It has to cover
  the world and be covered by the weapon. While it was a Babylon mesh the only
  slot that did both was a blended mesh in group **0** with `alphaIndex` at
  `Infinity` — Babylon drew a group's blended meshes last, and its default
  `alphaIndex` was already `Number.MAX_VALUE`, so any ordinary large number
  sorted the card in front of the capture skirt instead of behind it. **Since
  `BABYLON_EXIT.md` X4.3d it is our renderer's, and the slot is STATED rather
  than sorted into**: the first of the viewmodel's draws at group 0's
  `"afterGroup"`, after everything of group 0's, before the weapon ("The
  weapon, ours"). Its depth test is `always`, which keeps a near wall from
  cutting it; it WRITES depth, which makes the card the surface every depth
  reader sees; and the **bloom is composited over the finished frame and so cannot be
  covered at all** — `Game`'s `GlowRules.admits` drops everything off the stage
  while the kit is up.
- **…and it is therefore the one blended surface that must write NO COVERAGE,
  which is the alpha-channel rule read the other way round.** Every alpha-blended draw
  accumulates into the frame's alpha for free and every one of them wants to —
  except this card, which WRITES DEPTH. It is not in front of the surface a pixel
  records, it IS that surface, and it covers the whole frustum: on `ALPHA_COMBINE`
  at 0.985 it stamped 0.985 of coverage over the entire kit screen, and since
  `CelInk` scales its stroke by `1 - a` the screen came up with **no line work on
  it at all** — the world's, which is under the card and no loss, and the
  **weapon's outline with it**, which is the one thing the screen exists to show.
  The weapon's own pixels write `opaqueAlpha` and were never the problem; a
  contour straddles the silhouette it draws, so the half of every stroke lying on
  the card was erased and what was left read as an unshaded low-poly gun.
  `ALPHA_REPLACE_COLOR` with a fragment alpha of **0** is the pair that says both
  things at once, and it was the only mode in Babylon's table that could: colour
  is `SRC` against a destination factor of ZERO (a straight replace — which is
  what 0.985 was approximating), alpha is `srcA + (1 - srcA) * dstA`, which at
  `srcA = 0` is the destination untouched. Our draw keeps those factors and that
  0 (X4.3d). While the card was Babylon's the 0 was also `needAlphaBlending()`'s
  `alpha < 1` and therefore what kept it in the blended queue its slot depended
  on; our draw states the slot, and the 0 is the coverage rule's alone — there
  is no `backdrop.alpha` in `CONFIG` either way. **A second full-frustum flat
  would owe the same pair.**
- **The post-process chain has an order, and a display setting that switches an
  effect off REMOVES its pass** rather than zeroing its uniforms — an attached but idle
  pass still reads and writes the whole frame. The order is FXAA, shafts (`Volumetrics`),
  motion blur, paper grain. **All four are stages of OUR post chain** (the grade since
  X5.2c1, FXAA, the shafts and the blur since X5.2c2; "Our renderer's frame"), after
  Babylon's whole list, in the host's list order (`Game` assembles it), each switch its
  stage's `active()`: no slot, no append and no dance. Nothing throws if
  the order is wrong; the symptom is grain over a
  smear, which reads as a dirty lens. The red damage flash is painted by the grade's
  shader and goes off with it, leaving the HUD's damage arcs to tell the player where a
  hit came from.
- **FXAA is OUR stage, and its SHADER was ours before its pass was** (`shaders/Fxaa.ts`,
  the text as compiled in `shaders/wgsl/fxaa.ts` since X5.2c2, Babylon's own `fxaa`
  vertex stage beside it — no `scale` multiply — and its input read bilinear), because the
  one number that decides how soft the frame is — FXAA's sub-pixel blend — is a `const`
  in Babylon's text, at 1.0, FXAA's own "softer" limit. In this game nearly every pixel
  is past the edge test (one-pixel ink, a relief grain per pixel), so at 1.0 the pass
  blurred the frame more than it antialiased it, and a player preferred it off on a
  desktop. The text is Babylon's token for token but for `CONFIG.graphics.fxaa`'s three
  constants; until X5.2c2 it got in by being registered first under `fxaaPixelShader`
  for Babylon's own pass, and since then it is simply the stage's module, so there is no
  registration race left to lose. Its MALI arm never ran under WebGPU (the driver info
  Babylon tested is the empty string on every device) and is not in the text.
  Measured against FXAA off (mean |Laplacian| of luma, frozen frame, 1920x1080),
  Greyfen's `treeline` keeps 54% of its fine detail at 1.0 and 78% at the shipped 0.25,
  with the trunks' stairs smoothed alike; the edge threshold is not a lever here (0.166
  to 0.333 moved that 78.3% to 78.6%).
- **The grain is PAPER PINNED TO THE WORLD, and a grain keyed on the pixel is the thing
  it replaced — which is why the setting no longer says "film".** Walking past a wall
  under a screen grain slides the wall under a
  texture that stays put — a film over the scene rather than a world drawn on paper. So
  `PaperGrain` turns the frame's depth (`FrameTargets.depth`) back into a position and evaluates
  a 3D noise there. A texture fixed in the world has no single size, so it is a stack of
  power-of-two OCTAVES, each fixed in the world, weighted by how many metres a pixel
  covers at that distance (Bénard et al.'s dynamic solid textures): walking toward a wall
  fades finer octaves in and coarser ones out, and nothing slides. Five rules hold it up.
  **The shader divides only CAMERA-RELATIVE distances**, and where the eye sits in each
  octave's wrapped lattice is computed in float64 on the CPU and uploaded per level —
  a 2 km coordinate over a millimetre cell is a quarter-cell crawl in float32. **The
  footprint is never finer than the depth buffer's own step**, or distant ground shows
  the non-reversed depth32float's quantisation as contours in the grain. **The weapon is
  pinned to the CAMERA and the sky to the view DIRECTION** (`CONFIG.graphics.paper`'s
  `heldWithin` and `skyFrom`), because world paper slides across both; the cost is the
  blur's own, a wall hugged inside the weapon's band carrying camera paper. And **it has
  no clock** — the old grain's `time` is gone, because paper does not boil. Measured: a
  40 px yaw moves the grain 40–41 px with the scene (correlation 0.50–0.56 there, ~0 at
  0 px), and the pass is ~0.25 ms of GPU at 1920x1080 on the Windows box, eight extra
  copies attached against none.
- **THE SHEET IS LIT AND NOT LUMINOUS, and that is what makes the paper a rule a DARK
  map can take rather than a number each one has to dodge.** The paper is laid on
  twice — MULTIPLIED into the paint, which scales itself, and ADDED under it so a black
  shadow stays a sheet and not a hole — and the added half is the one that needs
  telling, being the only one left standing as the paint goes to zero. Worse, its own
  weight RISES as the picture darkens (`0.9 - lum * 0.5`, the pale flecks of sheet
  showing through heavy ink), so the two compound. Measured on Hollowmere before the
  fix: the grain held a near-flat **3.5–5.5 of 255 from the darkest band of the frame
  to the brightest**, which is **35% of the plate in the shadows against 5% on a lit
  wall** — and the eye reads the RATIO, so a night map was a spray of grey over black
  at the amplitude a noon map spends on a white wall. A sheet reflects what falls on
  it, so the added half now takes the light at the pixel: `mix(paper.litFloor, 1,
  smoothstep(0, paper.litKnee, lum))`. **Above the knee nothing changes at all**, which
  is why a bright map is untouched — 74% of a Coldharbour frame came back
  byte-identical — and **the floor is not zero**, or the shadow is exactly the hole the
  added half exists to prevent. After it, with `graphics.grain` down from the old
  screen grain's 0.055 to 0.03, Hollowmere moves **0.7–3.0 of 255 at 2.6–7% of the
  plate**, against Coldharbour's 1.1–2.3 at 1.1–5%.
- The cobblestone texture is 512² over a 1.5 m tile (`textures.ts`), sized for a
  camera **1.55 m above the street**. 512 is also written into the shader —
  `perturbNormal` takes its taps at a hard-coded `1.0 / 512.0` — so the two move
  together or every surface's relief is silently rescaled.
- **A world-mapped ground albedo gets the weathering drift too, and there it is
  load-bearing rather than a nicety.** The flat-colour path multiplies `base` by
  a slow world-space value noise so a 48 m merged block stops arriving in one
  tone; the ground path does the same with its own pair of numbers
  (`graphics.groundVariation`, a cell three tiles wide and a wider swing) for a
  different reason — a ground texture REPEATS, every 4 m on the valley floor,
  every 1.5 m on the street and every 3 to 3.5 m on the other two carriageways,
  and the eye finds a period in a ground plane faster than anywhere else in the
  frame. A drift keyed on world position has none to
  find. It is also why the tiles are painted with no feature larger than a
  quarter of their width: the big variation is this, and a tile carrying its own
  would only be advertising where it ends. The ground path skips the `vBaked.y`
  mask the flat path needs, because nothing that moves is ever ground.
- **A world-mapped height map's slope is measured in WORLD space, never in
  screen space**, and a band edge's smoothstep is **at least one pixel wide**.
  The two are the same artefact seen from both ends and both were exposed by
  the same change — a map stating a `floorSurface`, which turns 240 m of valley
  floor into bumped ground where before only a few square metres of cobbled
  street were. `dFdx(h)` measures the height's change across one PIXEL, so the
  slope a patch of ground reports depends on how big a pixel is there — a fact
  about the camera, not the ground — and at a grazing angle it differences
  unrelated grains and re-noises them every time the player takes a step; the
  relief boils. Central differences a texel apart are camera-independent, each
  tap is a filtered fetch the anisotropic sampler can do its job on, and the
  relief fades out on its own at range because the two taps converge as the mip
  chain smooths them, so no distance fade is needed. Meanwhile the terminators
  that relief puts around every grain are hard edges with no geometry behind
  them, and nothing in the pipe antialiases those — FXAA keys on luminance
  contrast and there is no MSAA — so `band` widens its smoothstep to `fwidth`
  wherever the band index moves faster than the authored 0.15 per pixel.
  Measured against a 4x supersampled reference of the same frame, ground at
  3–9 m: **1.8% of pixels off-reference before the floor had relief, 10.3%
  with it, 1.7% with both fixes** — the relief kept, and the whole frame now
  5.2% against the 5.8% it was before any of this.
  **Re-taken on WebGPU, and the map it has to be taken on has changed.** Greyfen
  was re-cut as a closed canopy, so its valley floor now sits in deep shade
  where the whole effect is under 0.2% of pixels and says nothing; Coldharbour's
  lit streets are the case that reads. There, standing on a spawn and looking
  down at the ground, off-reference at more than 8/255 in any channel: **0.00%
  with the relief off, 2.91% with the relief and the widening back at the fixed
  0.15, 0.85% as shipped** — so the widening takes about seventy per cent of the
  relief's aliasing back, against the eighty-six the original run recorded. The
  ordering is what matters and it is unchanged; the absolute numbers are not
  comparable, because the frame they were taken in no longer exists. Both
  counterfactuals are reached by editing the registered `celBand` include (or
  dropping `CEL_BUMP`) and then pushing a dummy define onto every cached cel
  material — see `VERIFYING.md`, because a re-registered include alone hands
  back the effect that is already cached.
- **A slope is not a depth, and the ground has both now.** A bump turns a normal
  and nothing else, so a bumped street was still stones PAINTED on one sheet:
  nothing on it hid anything and nothing cast a shadow, and a raking sun — the
  one light that should carve a street — lit it as a mosaic with shading on it
  (`reference-media/visuals.jpg` is what it was measured against). Two marches
  over the same height map at the same `bumpScale` put the third dimension back
  (`reliefParallax` and `reliefLit` in `wgsl/celSurface.ts`, `CONFIG.graphics.relief`):
  - **the sheet is the TOP of the relief** — height 1 — and everything is carved
    down into it, so no stone stands proud of the mesh the depth buffer and the
    ink know about. A recipe should put its highest features near 1: a whole
    field authored low is a surface sunk under its own mesh, which the parallax
    draws as a texture sliding as the eye moves;
  - **both marches treat height as a displacement straight DOWN in WORLD space**,
    which is exact here rather than a tangent-frame approximation, because the
    albedo is already projected down world Y — on a slope as on a level street;
  - **the relief's self-shadow is HARD and joins the map's** (`shadow *=`), so
    the key, the specular and the translucency all lose the light behind a stone
    together, and a groove loses a share of the AMBIENT (`relief.cavity`), which
    is what keeps a crack dark inside a tree's shadow where the key has gone;
  - **every relief fetch is `textureSampleGrad` against the UNDISPLACED
    footprint** (`groundGX`/`groundGY`, taken once in `main`). The mip chain is
    still the fade, exactly as the slope's taps had it; what the explicit
    gradient buys is that neighbouring pixels may be displaced by different
    amounts without that jump reading as a footprint — an implicit LOD off a
    displaced uv picks a tiny mip along every silhouette the relief draws;
  - **both fade with distance and the parallax has to**: its shift is depth
    over the view ray's rise, unbounded at a graze, so it goes to nothing over
    8–22 m and the rise is floored at 0.2. The shadow is not keyed on the view
    and carries to 30–60 m. The layer count is adaptive (40% of the cap looking
    straight down) and a crossing is refined with three secant steps, without
    which the side of a sett reads as a stack of plates;
  - **both are ONE SETTING, and Off is a uniform rather than a variant**
    (`Settings.groundRelief`, `CelMaterialFactory.setGroundRelief`, off by
    default on a coarse pointer). `reliefMarch` multiplies both fade amounts, so
    at 0 every pixel takes the early return each march already had for "past
    the fade" — a uniform branch, nothing recompiled — and the ground keeps its
    bumped slope and its cavity, read at the undisplaced height. Up close that
    is a visibly flat street (stones painted on one sheet again); past the fades
    it is the picture it always was.

  **What the height maps had to become for it**, because a field tuned as a
  slope is wrong as a depth: a sett was a flat crown reached a quarter of the way
  in, which carved as a TILE on vertical sides, so it is a pillow now; a sunk
  sett reached the mortar, which carved as a hole its own shadow filled black; a
  pebble or an asphalt chip standing proud drops a shadow SPECK, and a field of
  them reads as pepper, so they stand barely proud; and dried ground is PLATES
  with a rounded lip and a tilt of their own rather than crumb with a groove
  scored through it — the tilt being what a low sun reads, one plate facing it
  and the next turned away. Cost, measured at eye height down a street in a
  1920x1080 headless frame on the Windows box: `gpu.frame` 1.61 → 1.93 ms on
  Cinderhaven's cobbles, no measurable change on Harrowmead's (1.54 → 1.50), and
  frame rate within 3% on both (one run each), the frame being draw-call bound. **The
  supersampled aliasing figure above has NOT been re-taken with the depth on**
  (`FINDINGS.md`).
- **Two up-facing surfaces must never share a plane.** The merge is per colour, so a
  floor slab and the plinth under it land in *different* meshes and their draw order is
  arbitrary — a shared top face is a depth-test tie broken per pixel, which strobes as
  the camera moves. It does not read as z-fighting stipple either, because the two
  surfaces are different colours: the tavern's taproom flickered between blue-grey
  stone and brown boards across all 130 m² of it. Boards stand proud of their plinth
  (`buildTavern`, `buildTownhouse`). Coplanar faces within **one** colour group are
  fine — they merge into a single mesh, which is why gable roofs meeting at a ridge are
  not a bug.
- **An impact disc is lifted off its surface (`effects.discLift`, 0.02 m) and
  that is not cosmetic.** A quad coplanar with the wall it was thrown from
  z-fights, and a flickering impact reads as a broken decal rather than as
  dust. It is the same tie the entry above describes, arriving from the other
  direction: there the fix was standing one surface proud at build time, here
  it is offsetting along the pick's own normal at spawn.

## Why the frame is draw-call bound

**Where this stands now (current as of 2026-10-04, and not part of the
measurement below).** Two of the three levers costed here have landed: `main.ts`
sets `compatibilityMode = false`, and the glow landed as `GlowPass` (see "The
glow: what the depth share replaced", below). The third's real version — fewer
active meshes, or a cheaper walk — landed as three things: the paint palette
(the next section), `WorldCulling`'s candidate list (`ENGINE_UPGRADE.md` S1,
and "Block visibility" above) and the size gate
(`CONFIG.graphics.culling.minPixels`). Every table here predates all of that and
is history; what still stands is the mechanism and the instrument. Lever 3's "the
walk is the wrong half" held at 320 m and not at 1500 m — "Block visibility" has
why. On a phone the balance may well differ, and the fill lever for that case is
`FINDINGS.md` 5's glass fragment.

This was measured on the Windows box, cause located, three levers costed. It
corrects the WebGL2 reading that called Coldharbour FILL-bound — the reading
`backed` glazing was built against — and the glow reading `GlowPass` replaced,
both written against a backend where a draw call was cheap.

It was opened by a symptom rather than by a sweep: the big maps that used to
run over 100 fps now struggle to hold 60, and the GPU sits at 25-30%
utilisation while they do it.

### The measurement that settles it

Coldharbour, a live round with sixteen bots, warm, uncapped, headless Chromium
on the RTX 4070 Ti SUPER. **The same frame at a sixteenth of the pixels costs
the same milliseconds:**

| render size | fps | frame |
| --- | --- | --- |
| 1920x1080 | 45.9 | 21.8 ms |
| 960x540 | 45.7 | 21.9 ms |
| 480x270 | 46.0 | 21.7 ms |

`setHardwareScalingLevel` is the right instrument here and hiding geometry is
not, which is the methodological half of this section: it varies the pixel count
and **nothing else**, where hiding the glass varies fill, draw calls and active
meshes together and can never say which of the three it just bought. Hollowmere
answers the same way — 157, 145, 164 fps down the same three rungs, which is
noise around a flat line.

### Where the time goes instead

The rAF callback wrapped, `scene.render` wrapped inside it, medians over 246
frames on Coldharbour:

```
interval 21.5 ms | in the rAF callback 21.3 ms
                 |   scene.render()     19.6 ms
                 |   the game's own JS    1.7 ms
```

The callback fills the interval, so **the main thread is the wall and the GPU
is starved rather than busy** — which is what the utilisation reading that
opened this section means, and it is worth knowing that it means that, because a
GPU at 25% looks like headroom and is the exact opposite. Note also that the
game's own JS is 1.7 ms of a 21.5 ms frame: **the per-frame CPU ranking
(`docs/profiling.md`, beside the `render` bar) is still
right about what is expensive inside `updateGameplay`, and that whole budget is
now under 8% of the frame.** Inside `scene.render`, by Babylon's own phase
observables:

| median ms | Hollowmere | Coldharbour |
| --- | --- | --- |
| whole frame | 6.1 | 19.4 |
| `_evaluateActiveMeshes` | 1.8 | 3.4 |
| render targets | 0.8 | 4.5 |
| main draw phase | 3.0 | 11.0 |

All three of those are JS.

### The draw count predicts the frame, and nothing else does

Draws counted by wrapping `drawElementsType` and `drawArraysType`, attributed
by phase, live round:

| per frame | Hollowmere | Coldharbour | Harrowmead |
| --- | --- | --- | --- |
| draw calls | 857 | **2,647** | 2,238 |
| — render targets | — | 883 | 820 |
| — main pass | — | 1,760 | 1,414 |
| active meshes | 240 | 903 | 879 |
| frame | 6.1 ms | 19.4 ms | 18.7 ms |

Hollowmere to Coldharbour is **3.09x the draws against 3.18x the frame** — a
fit to within 3%. Triangles are 1.96x and do not fit. Pixels are identical and
do not fit at all. (The main pass's surplus over its active meshes was the
inverted-hull outline shells, a second draw per outlined mesh; the ink has been
one full-screen pass since 36855c2.)

### Why the backend changed the answer

Babylon's WebGPU backend pays substantially more CPU per draw than its WebGL2
one: a pipeline-state hash and lookup in `WebGPUCacheRenderPipeline`, a
bind-group cache lookup or rebuild, and dynamic uniform-buffer offset
management, on every draw. WebGL2 was closer to a `glDrawElements` beside a few
cached uniform binds. **So the swap raised the SLOPE and not the intercept, and
the crossover is the draw count.** That is why the two small maps came out of
the migration faster and the two big ones came out much slower, and why the
migration's own gates never caught it: they were green, and they were green
because the game still ran.

**That paragraph is derived and not measured, and it cannot be measured here**
— there is no WebGL engine left in the tree to A/B against, by design
(`CLAUDE.md`), and re-introducing one to settle a ranking would cost more than
the ranking is worth. What backs it is the one lever that isolates the
submission path and changes nothing else, which is the first below.

### The three levers, costed

Single-lever A/Bs in the page on Coldharbour. The baseline itself drifted -4 to
-6% across the run, so **read nothing under about 8% as real**:

| lever | Coldharbour |
| --- | --- |
| `engine.compatibilityMode = false` | **+25.8%** |
| the GlowLayer disabled | **+22.5%** |
| `scene.freezeActiveMeshes()` | **+14.8%** |
| every `paneGroups` mesh hidden | +1.5% |
| the shadow generator's `renderList` emptied | -9.7% |

The last two are the null results and both are useful: the glass is the WebGL2
reading's lever and no longer moves anything, and the shadow pass reads
*negative*, which is drift plus whatever emptying an explicit render list does
to Babylon's own path — either way the shadow pass is not where the frame is.
Stacked, which is the number worth having:

| Coldharbour | fps | frame |
| --- | --- | --- |
| baseline | 47.8 | 20.9 ms |
| bundles | 61.3 | 16.3 ms |
| + no glow | 75.7 | 13.2 ms |
| + frozen active meshes | **102.1** | 9.8 ms |

Harrowmead tracks it the whole way: 53.5 -> 66.3 -> 79.3 -> 108.8.

**1. `compatibilityMode = false` is real, and it is the only one verified.** It
is Babylon's WebGPU render-bundle submission path; it changes how draws are
submitted and nothing about what is drawn, which is why it doubles as the
evidence for the section above. Costed end to end through the real boot path
with `gate.mjs --uncap`, both runs in one session on this machine:

| warm fps | baseline | bundles | p95 |
| --- | --- | --- | --- |
| Hollowmere | 165.8 | 192.6 | 7.3 -> 6.6 ms |
| Greyfen | 183.9 | 211.1 | 6.2 -> 5.6 ms |
| Coldharbour | 47.2 | 59.4 | 22.7 -> 18.6 ms |
| Harrowmead | 54.2 | 68.6 | 20.2 -> 17.2 ms |

**The picture does not move.** `bank.mjs --check` comes back 0/255 on all
sixteen reference frames with the flag on, against a 0/255 control taken in the
same session with it off; `gate.mjs`, `shaders.mjs` and `npm run build` all pass
with no page error, no console error and no WebGPU validation complaint.

**What the bank does NOT prove is the case the flag is actually about**, and
this is the part worth keeping: the bank is a FROZEN frame, and
non-compatibility mode's documented risk is state CHANGING between draws. So
the evidence that landed it is a different script — a live round on
Coldharbour, Harrowmead and Hollowmere with the bots fighting, six bots killed
into ragdolls, every one of Coldharbour's 24 panes broken in a single frame,
six overlapping blasts and a turret tracking for 180 frames, run with the flag
and without it and reporting the same thing both times. **This has LANDED**
(`main.ts`, with the argument on the line) and it is the reason this section
calls it no longer a lever but a fact.

**2. The GlowLayer had inverted, and the fix has LANDED as `GlowPass`.** The
layer was 883 of Coldharbour's 2,647 draws, every `MapBuilder` mesh drawn as
opaque black into a buffer it cannot light so that the glow buffer could
depth-occlude. `GlowPass` borrows the frame's own depth for that occlusion and
draws the emissive meshes alone; what it replaced is "The glow: what the depth
share replaced", below.

**3. `scene.freezeActiveMeshes()` is a diagnostic and must not ship.** It
freezes the active list, so a bot that walks into view, a pooled effect, a
grenade, a shard and a spawned ragdoll all stop appearing — in a game whose
every mesh is pooled that is not a trade, it is a bug. What the +14.8% measures
is `_evaluateActiveMeshes` walking **2,488 meshes to find 903**, and the real
version of that saving is having fewer meshes to walk or a cheaper walk, not a
frozen list. **"Fewer meshes to WALK" is the wrong half and the palette section
below measures it**: the ~1,580 the walk rejects are worth 0.8 ms of the 3.3,
and the ~900 it keeps are the other 2.5. Fewer ACTIVE meshes is the only fix.

## The paint palette: why colour left the merge key

`mergeByMaterial` keys its outer map on the material INSTANCE, so a 48 m block
used to split once per paint colour, and that was half the frame's draws. This
answers whether the draw count itself can come down — the open question the
draw-call section above ended on — and the answer is that it can, by about
half. Measured on the Windows box, landed 2026-08-26 (6bb50c3); every "before"
below is the tree of that day.

### What landed

Albedo per vertex, behind `#define CEL_PALETTE`: a 1-based slot in `uv2.x`
written per source mesh by `MapBuilder` before the merge, indexed into a
`celPalette` array on the materials that read one — `getWorldCel`, and since
then the soldier rigs' `getBodyCel` with a kit palette of its own — since
`BABYLON_EXIT.md` X4.1d no material at all but our renderer's recipe
(`bodyCelRecipe`, the table in the material's block under `CEL_OWN_PALETTE`)
— (the world's ink twin that was the second reader at the time is gone with
the ink hull).
Slot 0 is "not paletted", which is what an unwritten attrib gives, so a colour
past `MAX_PALETTE` (128) keeps its own material and merges the way everything
did before. Only `BlockMerge` paletteises, which exempted the map editor's build for free.

### The emissive palette (2026-10-08, `PERF_PLAN.md` A2)

**The light sources are paletted too, into a table of their own.** The albedo
palette refused an emissive because it was a different SHADER rather than a
different colour — `getEmissive`'s unlit `StandardMaterial`, its colour a
uniform with no vertex path — so a 48 m block still held one mesh per lamp
colour, and every one of them is drawn twice: into the frame and into the
glow's mask (`FINDINGS.md` 43). `shaders/EmissiveWorld.ts` is that shader (a
`ShaderMaterial` when it landed, a key of ours since X6.1c): the colour a slot in `uv2.x` written by the same
`writePaletteIndex`, `MAX_EMISSIVE_PALETTE` (32) entries, slot 0 graceful
overflow exactly as above. **Two materials, not one**, because `overGlass` is a
polygon offset and an offset belongs to the material: `MapBuilder`'s block merge
picks by the source's name (`emissive-#rrggbb[-over-glass]`, `plainEmissive` in
`merge.ts` — as strict as `plainCelHex` and for its reason).

**The frame is the same pixel.** With lighting off, the stock material's output
reduces to `clamp(emissive)` at alpha 1, then `EmissiveFog`'s `mix`; the WGSL
does that term for term, the fog pair computed on the CPU as the plugin's was.
So it writes coverage 1 in the frame and in a probe alike, as that material did
— a literal, and the one shader where a literal is right, because it is what
was there. (Its body is `shaders/wgsl/emissiveWorld.ts`, which our renderer
draws through `render/emissiveWorld.ts` against the frame's `camPos` — in a
bake the probe, passed — so what follows is the history of Babylon's bake,
which X3.7c deleted with the material's Babylon stages.) **Its EYE was the
cel materials' `camPos`**, pushed by
`CelMaterialFactory.updateCamera`, and never `ShaderMaterial`'s
`cameraPosition`: Babylon writes that from `scene.activeCamera`, which a
`ReflectionProbe` does not change — its renderer draws with the player's
camera and moves only the scene's forced view position, which is what the
stock material's `scene.vEyePosition` read. The first cut declared
`cameraPosition` and so fogged every lamp a bake captured from wherever the
player stood; a probe more than `fogEnd` from the camera baked its
neighbours' windows as flat fog. The frozen-frame comparison could not see it,
because it compares the frame and not what a probe holds. Measured by cutting
one Coldharbour probe's list to the palette's lamps (13 meshes; fog 130-480 m)
and reading its six faces back after a bake with the camera AT the probe and
one 600 m off it: with `cameraPosition`, 1.44% of texels moved — every lit
one, 1.36% of the cube — at 1.74/255 mean, against a same-place control of
0.16% and 0.03-0.05; with `camPos`, 0.08% and 0.024, inside its controls'
0.06-0.08% and 0.015-0.030. That control is not zero on either build, and it
does not depend on the eye. **The fire and the blast read the same eye for the
same reason** (`FlameMaterial.setEye`, and `BlastMaterial.setEye` until
`BABYLON_EXIT.md` X4.4c, since when the billows are ours and read the frame's
`camPos`), and so did their mask twins: both had declared `cameraPosition` and the fire's comment
claimed the active camera was the probe. A blast stood 12 m off a probe and
added to its list: 1.50% of texels moved at 1.88/255 before, inside the control
(0.12% and 0.037 against 0.09-0.13% and 0.024-0.038) after. No probe draws a
blast in play (a pool, not `map.visuals`); Babylon's bake drew a far fire as a
few dark texels and the one stood around a probe not at all, a bug of its own,
and ours draws none (`FINDINGS.md` 51) — so the fire's half is a correctness fix that no
picture can show until that one is found. It declares a WHITE `emissiveColor`, as the fire declares one, which is what
`GlowRules` asks of it (`WorldGlow`, through `emissiveMaterialOf`).
`vertexShading` skips it (`isEmissiveWorld`). **Since X3.7c it is a material
OBJECT and no program**: our renderer draws the palette in the main pass
(`render/WorldBlocks.ts`, the bake's own program), into a probe's faces and
into the mask (`render/WorldGlow.ts`, the same body under `GLOW_MASK`,
through the main pass's view of the culls), no mesh is made of it
(X3.7b), and the map editor's build never merged its blocks, so it never wore it
either — which left Babylon's two stages and the mask twin drawing nothing
anywhere, and X3.7c deleted them. The object stays (`EmissiveWorldMaterial`
extends `Material`): the merge keys on it and the factory hangs its recipe off
it. A palette ours cannot hold and a mask it cannot draw are the world's
failure ("The palette, ours", under the glow, below).

**The bloom is the one thing that changed, and it changed toward the wall.**
`GlowRules.colour` fades a bloom by the fog at a mesh's bounding-sphere centre,
and a palette mesh is every lamp in a block — a centre that is usually BEHIND
the frontage you are looking at, which would fade the near window as if it
stood at the far one. So the mask fades each pixel by its own distance on
`fogAmountAt`'s curve, and that material's colour reaches the mask unfaded:
`WorldGlow`'s rule hands it over at a fade of 1, and no Babylon mesh wears it
for `GlowRules.colour` to fade (the per-mesh test that skipped it,
`fadesOwnBloom`, went at X3.7c's review). Measured on Hollowmere at night (the one map where the
harness's run-to-run floor is near zero): three of twelve poses moved, all of
them distant windows' halos and none of them a window — the chapel's windows
at ~60 m from the spawn, 1.3% of pixels, 0.019 mean/255, max 50, the halo
slightly STRONGER, which is the old centre having over-faded them. On
Coldharbour, Cinderhaven and Greyfen the change is inside the harness's own
cross-run noise.

**What it bought, counted** (`merge:hash` by name: every non-emissive visual,
collider and list byte-identical on all eight maps, emissive vertex and index
totals equal):

| map | emissive meshes | glow mask draws, mean / max over 7 spots x 8 headings |
| --- | --- | --- |
| Coldharbour | 114 -> 46 | 31.4 / 114 -> 15.0 / 48 |
| Cinderhaven | 102 -> 53 | 30.0 / 92 -> 17.9 / 52 |
| Hollowmere | 52 -> 29 | 11.2 / 29 -> 6.9 / 17 |
| Greyfen | 25 -> 10 | 6.2 / 17 -> 2.8 / 7 |
| Harrowmead | 17 -> 4 | 6.9 / 18 -> 3.1 / 7 |
| Kurenai | 6 -> 4 | 3.0 / 6 -> 2.4 / 5 |
| Sarab | 7 -> 7 | 2.1 / 8, unchanged — one lamp colour a block |

The mask column counts the FIRES too (`FlameMaterial`, its own material and
never paletted), which is why it does not fall in proportion to the first.
Spots are each flag and both home spawns at eye height, bots off.

Each of those is a mesh in the main pass as well as a draw in the mask, and
every one carried a material switch of its own. Its frame cost on the phone is
not measured.

### Before: what the draws were made of (2026-08-26)

Every active mesh attributed to what built it, and counted once for each pass it
is drawn in. Coldharbour, same session:

| bucket | meshes | materials | outline | glow | shadow | draws |
| --- | --- | --- | --- | --- | --- | --- |
| **world (BlockMerge)** | **409** | **55** | 346 | 409 | 401 | **1,565** |
| soldier rigs | 237 | 11 | 0 | 237 | 0 | 474 |
| vehicles | 48 | 12 | 48 | 48 | 0 | 144 |
| glazing | 72 | 72 | 0 | 71 | 0 | 143 |
| terrain | 49 | 1 | 0 | 49 | 0 | 98 |
| viewmodel | 28 | 7 | 14 | 28 | 0 | 70 |
| rim/ridge | 20 | 2 | 20 | 20 | 0 | 60 |
| everything else | 39 | — | 1 | 19 | 0 | 59 |
| **total** | **902** | 180 | 429 | 881 | 401 | **2,613** |

**The village is 60% of the frame's draws and it is drawn 3.8 times per mesh** —
once for itself, once for its outline shell, once as an occluder in the glow
buffer, once into the shadow map. (Two of those four are gone since for other
reasons: the outline column is the inverted hull the ink pass replaced, and the
glow column is the whole-scene occluder pass `GlowPass` replaced.)

Simulated by re-keying the merge on the shader VARIANT
(`cel`/`gloss`/`trans`/`glass`/`ink`/`emissive`) with the sway layer and the
exemption set kept, which is what a merge could honestly collapse to:

| map | blocks | world meshes now | colour out of key | per block, now -> then |
| --- | --- | --- | --- | --- |
| Coldharbour | 45 | 416 | **90** (4.62x) | median 10 -> 2 |
| Harrowmead | 44 | 438 | **131** (3.34x) | median 9 -> 3 |
| Hollowmere | 32 | 332 | **59** (5.63x) | median 11 -> 2 |

Harrowmead collapses least because it carries 104 `trans` and 100 `ink` meshes
from the swaying groups' twins, which are real shader differences and stay in
the key. Coldharbour is 349 `cel` against 51 `emissive`, 8 `trans` and 8 `ink`.

### The prototype, and what it bought

Before any of it was built, the outer key was changed to the variant for one
run — **the picture wrong on purpose, only the cost being read** — and then
reverted. Same script, same session shape, 3 x 6 s each:

| | Coldharbour | Harrowmead |
| --- | --- | --- |
| fps | 48.3 -> **77.2** | 52.6 -> **83.0** |
| frame | 20.6 -> 12.8 ms | 18.8 -> 11.9 ms |
| draws | 2,641 -> 1,397 | 2,332 -> 1,361 |
| main draw phase | 9.1 -> 5.0 ms | 8.3 -> 4.6 ms |
| render targets | 3.4 -> 2.0 ms | 3.3 -> 1.9 ms |
| `_evaluateActiveMeshes` | 4.3 -> 3.2 ms | 4.1 -> 3.2 ms |
| active meshes | 900 -> 577 | 889 -> 574 |
| world meshes / draws | 409 / 1,565 -> 88 / 305 | — |
| shadow renderList | 408 -> 86 | — |

**+60% and +58%**, on the two maps that need it. For scale, every other lever
ever measured on this frame: `compatibilityMode = false` +26% (landed), the
GlowLayer deleted outright +27%, the glow AND every world outline off together
+19.5%.

**Why it converts better than the shell levers, which is the part worth
keeping.** Taking the outline shells and the glow occluders away removes draws
that reuse an already-bound material — measured at about 2.3 us each. This
removes MESH draws, each carrying a material switch, and those measure about
6.3 us each: Babylon's WebGPU backend pays a pipeline-state hash, a bind-group
cache lookup and a dynamic-UBO offset on every draw, and a material change is
what makes all three miss. That is the draw-call section's mechanism arriving
from the other side. **So a draw is not a draw** — say which kind before
predicting a saving from a count.

### After: through the real boot path

**Costed through the real boot path with `gate.mjs --uncap`, both runs in one
session on this machine**, which is the instrument the draw-call section quotes
and so the one to compare against:

| warm fps | before | after | p95 |
| --- | --- | --- | --- |
| Hollowmere | 148.4 | 185.1 | 9.5 -> 7.3 ms |
| Greyfen | 167.6 | 203.3 | 8.1 -> 6.4 ms |
| Coldharbour | 48.9 | **66.9** | 25.5 -> 17.7 ms |
| Harrowmead | 52.2 | **61.7** | 25.3 -> 20.6 ms |

**The two instruments disagree on the size and the honest range is +18% to
+81%.** An in-page probe over 3 x 6 s of a warm round reads Coldharbour 48.3 ->
87.5 and Harrowmead 52.6 -> 80.2; `gate.mjs`'s 8 s window right after its
warm-up reads +37% and +18% for the same change. Both are live rounds, so bots
dying and ragdolls spawning are in both. **What is not in dispute is the draw
count**, which is the same number however it is sampled: Coldharbour 2,641 ->
1,431 and Harrowmead 2,332 -> 1,551. Quote the gate figures and say which.

Against the reference bank of its day, **sixteen of sixteen frames came back
within 0.19 to 3.26 mean/255** (`borderland` exactly 0), against 43 to 108 when
the world first drew. The residue was the trade rather than noise, and both
causes it was put down to — lines between differently-coloured parts of one
building gone, and an ink twin darkening thin surfaces — belonged to the
inverted-hull ink, which the full-screen ink pass has since replaced.

### The trap it found, and the heuristic it broke

Two bugs were found on the way and both are fixed; the second (an ink twin in a
reflection render list) went with the ink twins themselves. The first is
recorded because it is not obvious and will be met again by anyone adding an
attribute — `CelShader.ts` states it again where `uv2` is declared:

- **An attribute must be DECLARED in the WGSL source, not merely listed on the
  material.** `vertexInputs.uv2` without `attribute uv2: vec2f;` is "struct
  member uv2 not found", the shader module fails, and under
  `compatibilityMode = false` one bad module invalidates the render bundle and
  takes **the entire frame black** — sky, glazing and all. Nothing appears in
  `consoleErrors`; the cascade is a wall of "Invalid RenderPipeline ... is
  invalid due to a previous error" with the real message above it. This is the
  first real instance of the moving-state risk `main.ts` warns about, and it
  arrived from a direction that warning does not describe.

**The bake's enclosure test (`ReflectionSystem.encloses` then, `exclusionOf`
since X3.7c) had to be rewritten and that is a consequence worth
generalising.** It was a bounding-box containment test, and it worked
only because of a property the palette removes — the merge split per colour, so
"a colour that appears once appears in a mesh of its own" and the test picked
out small meshes. With one mesh per block the smallest thing it could remove was
a 48 m block, and it could not tell a tower's probe standing in its own shaft
from a water probe floating in open marsh inside the same extent. Greyfen's
marsh cost one exclusion and that one was the near treeline. It now asks the
BLOCK KEY, which `PaneBlocks` and `BlockMerge` already file under identically.
**The general lesson: a heuristic that reads merged GEOMETRY is a heuristic with
a hidden dependency on how the merge is keyed.** A solid-mass test against the
collider boxes was tried first and is the wrong answer — 17 of Coldharbour's 40
glazing probes stand in open air rather than in mass, and `curtain2` regressed
to 30.5/255 under it against 1.9 with the block key.

### A correction to the draw-call section, so nobody re-runs it

`ENGINE_UPGRADE.md` (wall 1) carries the two null results measured beside this
— a selection octree and `scene.freezeActiveMeshes()`. The one it does not:

- **The draw-call section's third lever calls the `_evaluateActiveMeshes`
  saving "fewer meshes to walk", and that half is wrong.** Disabling every mesh
  the walk REJECTS took it from 2,063 walked to 880 and the cost only moved
  3.30 -> 2.51 ms: about 2.5 ms of it is the ~900 meshes it KEEPS.
  `doNotSyncBoundingInfo` on all 1,380 frozen meshes moved nothing, because a
  frozen matrix already skips it. Fewer ACTIVE meshes is the only fix — which
  is this section, and it is what took amEval 4.3 -> 3.2 above.

That held at 320 m. At 1500 m the walk itself is the wall, and the 0.67 us per
rejected mesh this method implies (0.79 ms over 1,183) under-reads it by 1.6x —
"Block visibility" above has why.

## The paintwork: hand-painted marks on what is close

A surface within a few metres carries MARKS over its flat colour: a trowel's pass
and a crack in plaster, grain and knots in a beam, straw in a thatch, folds and
stitching on a soldier, and the finish gone off a rifle's edges. The colour under them, its
light and its ink are untouched. `Settings.paintwork` ("Painted detail") turns all of it
off with one uniform; it is off by default where the pointer is a finger.

- **A mark is something that HAPPENED to the surface, and it has a shape and an
  end.** Three things were tried and look wrong in this frame: shapeless noise
  (camouflage), streaks with no ends (brushed metal), and a flake in every hand's
  breadth (petals on a pavement). `world/paintTiles.ts` paints one 512-texel tile a
  kind with a brush and a pen, in code: red is where the brush went darker, green
  lighter, blue a pen line, black the surface left alone, which is most of it.
- **The shader cuts each mark at its half**, so its edge is as hard at arm's length
  as a band of light's. As the tile shrinks under a pixel the cut lets go to plain
  coverage, so a mark thins out and never flickers, and from `paintwork.from` to `to`
  metres it gives way to the flat colour: down a street the picture is the silhouette,
  the light and the ink.
- **On the world, a COLOUR says what it is a colour of** (`world/surfaceKinds.ts`): a
  merge keeps nothing of a wall but its palette slot, so the kind rides in the fourth
  component of `celPalette`. A colour nobody has classed keeps its flat fill, so a new
  one is never wrong, only plain. Two materials that share a hex share its marks; a
  builder that wants them apart gives one a hex of its own.
- **`world/paintLayout.ts` says WHERE a mark lies**, in metres in `uv`, after the merge
  and before the upload. A flat face of timber runs along its own length from its own
  corner, so two planks are two planks; one wider than a board is parted into planks by
  the shader. Any other flat face is laid in world metres, so a wall cut up round its
  windows is one wall. A round thing says only which way it runs and the shader takes
  its position. A rigged leaf is skipped: its `uv` is the wind's.
- **A tile with nothing over its edges is turned over at random, repeat by repeat**
  (`LOOSE_TILES`), which is what hides the period in a long wall. Grain, courses and
  stitching run on and are not.
- **What is CARRIED states its kind on the part** and wears its marks in its own frame
  (`CEL_OWN_MARKS`, `vMarks`), so they go with a sleeve: a soldier's by its kit slot
  (`SoldierModel`'s `KIT_SURFACES`), the weapon's and the arms' by
  `ViewSegment.surface`. `FigureMesh` lays its own coordinates as it draws a sheet, so
  stitching follows a strap's edge. **The accent has no marks: it is the friend/foe
  colour.** The far body has none: a desktop's swap is past where they fade, and a
  phone, whose swap is nearer, has them off by default. A VEHICLE says it by the
  colour (`HullPaint`), and has three kinds of its own, `armour`, `steel` and
  `rubber`, whose marks are a hand long: "The hulls, ours".
- **A light mark on something carried adds a little that is not a share of the
  colour** (`paintwork.bare`): a gun is nearly black, and a share of that is nothing.
- **The weapon's edges are found, not painted** (`entities/wornEdges.ts`,
  `CEL_WORN_EDGES`): a side two triangles share that sticks out and turns by more than
  35 degrees is an arris, and each corner carries its distance to its triangle's three
  sides, which interpolates to the exact distance at every pixel. The shader draws a
  broken line along it, no wider than a share of its distance from the eye
  (`paintwork.worn`), or a raised stock is patched rather than worn.
- **A weapon's FINISH may overrule the part's kind and say what is under its coat**
  (`markKind`, `markBare`, set by `CelMaterialFactory.getFinish` and read under
  `CEL_OWN_MARKS` alone): a stock modelled for polymer takes a wood's grain
  (`gunstock`, a tile of its own, `timber`'s grain being a building's and a hand
  apart), and a white coat wears through to dark metal where the rule above would
  only have made it lighter. The three numbers a finish added to the material's
  block lie in the padding before `transColor`, so no other material moved.

**What it costs**, on the RTX box: 0.02 to 0.13 ms of `gpu.frame` at 3840x2160 (three
maps, on against off, interleaved); 54 to 140 ms of a map's build for the layout, and
~0.1 s once at boot for the tiles and the edges. It adds one texture, 15 of the 16 a
stage may sample in the world's variant, and no draw. No phone has been measured.

## The walls' relief: brick, stone, concrete, a coat broken off them, timber and slate

A mark changes a wall's colour and the light goes on treating it as one sheet, which
beside a street of cobbles that each catch the sun reads as card. So a wall of **brick**,
**mud** or **plaster** has relief (`shaders/wgsl/celWall.ts`, `CONFIG.graphics.wallRelief`): a
brick leans a little out of true, its arris takes the light on one side and loses it on the
other, and where a coat has gone there is a lip, the shade it throws, and what it was laid
on behind. **Timber** has eased arrises, an adze's cuts, splits along its grain and gaps
between its planks, and a roof of **slate** is laid slate over slate. **Stone** that is a flat
wall is laid in courses of its own, and **concrete** has the holes its ties left and is broken
down to its bars. It is on with the Painted detail setting and off with it.

- **It bends the normal before the light's bands are cut**, exactly as the ground's relief
  does (`perturbNormal`), so what it draws is hard steps of the frame's own light. Every
  shadow lookup keeps the geometry's facet: the relief is a fiction, and a lookup pushed
  along it leaks light at its edges. **And a wall turned from the key has none of it** on any joint or
  broken edge: all of it is carved into the sheet, whose own mass is between the two, and the shadow
  map cannot say so of a wall that is one solid box (`shadowVisibility`). Lightning the same.
- **It has DEPTH, and the eye's ray is what finds it.** A slope turns the light and hides
  nothing, so a patch of bare brick was a sticker on a sheet. The sheet is the TOP, as it is
  for the ground (`reliefParallax`), and all of it is carved in, so nothing stands proud of
  the mesh that the depth buffer and the ink know. Where the coat has gone the look goes on
  in until it meets the coat's broken side or what is `thick` behind it, marched and then
  halved in on, since the edge is a noise. A joint is a slot with straight walls and a brick
  whose face has gone is a box, so where a look meets either is worked out and costs no march.
  The shade each throws is the same question asked toward the light. What the depth moves
  is put away with the size of a pixel and not with the distance, there being no mip chain
  to have flattened it first. The **Ground relief** setting stops the look
  (`reliefMarch`) and leaves the slopes and the shades.
- **The broken side is measured off ONE slope** (`coatOver`), never the slope at the pixel:
  that is another number in every triangle, so a depth made of it is torn along each line of
  the lattice, and a look through the tear draws a patch of dots.
- **What breaks has straight edges.** The coat's outline is a contour of `chipped`, a noise
  on a lattice of triangles with a plane over each, so its contours are straight lines and
  its slope is exact and one a triangle. A smooth noise's contours are round, and a wall of
  them is a cheese.
- **What is behind a coat is the BUILDING's, and its colour says which** (`BACKINGS` and
  `backingOf`, `world/surfaceKinds.ts`): mud brick under Sarab's mud and its limewashes, fired
  brick under the city's render and the manor's stucco, riven lath in a timber frame, split
  bamboo and earth under shikkui, rubble under the chapel's limewash, concrete block under the cement
  render of Sarab's flats and fuel stations. It rides the palette's
  `w` beside the kind (`BACKING_STEP`), so a colour used for two sorts of wall has one thing
  behind both, and **a new coat's colour owes a row there or it never breaks**. So what is only PAINTED
  a coat's colour owes a colour of its own, a hair off: a sign, a banner's hem, a window's blind.
- **Every backing is a course of units** (`wallRelief.backs`): a lath is a unit 1.2 m long and
  4.6 cm high, and one that has gone is a sunk unit 9 cm deep. A new one is a row of numbers. Each
  states how `thick` the coat over it is and whether the coat's broken side is the coat's own
  colour (`core`): a limewash is a skin on brown mud, and lime plaster is lime right through.
- **Bare stone is a backing with no coat over it**, so the same row lays a chapel's wall and
  what shows where its limewash has gone. `wild` is what makes it stone: each joint strays
  from its place by a hash of its own and a course of long stones follows one of short
  (`masoned`), and `round` is what is gone from their corners. A field wall's stones are small and
  furthest out of true; a gatehouse's blocks are big, close and near true. **No row's joints are
  heavier than another's**: a field wall whose gaps were 22 mm wide and 7 cm deep, as dry stone's
  are, was a wall drawn in bold beside the chapel, with a dark diamond wherever four corners met.
- **Stone is laid only where it is FLAT.** Half the stone in the kit is modelled, joints and
  all, and courses drawn over those are a second wall on the first. So a stone's colour has a
  row in `BACKINGS` or it has none: `DARK_STONE` has none, being the core behind a ruin's
  modelled stones and every corner stone and lintel, which is why the gatehouse has a stone of
  its own. Ashlar, granite, sandstone and boulders have none either. And nothing under 0.95 m
  high is laid (`WALL_KINDS`): the trough is one stone, cut out.
- **A corner stone beside a coursed wall owes its joints.** Stacked touching, a tavern's quoins
  are one flat pier; they stand 14 mm apart, as the chapel's do.
- **Concrete is its own coat.** Where it has gone there is broken stuff 4.5 cm in and a grid of
  bars standing 2.4 cm out of that (`bars`), so a look meets the bar first and the sun lays its
  shade on what is behind it. A tie's hole is where the painted tile drew one (`ties`), so
  the places in `paintTiles`' `concrete` and in the shader move together.
- **A board knows its own edges.** `paintLayout` lays each from one long edge in a stretch of
  `uv.y` of its own (`BOARD_STRIDE`), with its breadth in `uv2.y`, so the shader finds both and
  eases them: down a beam's length that is the line of light that says it is solid. A face too
  wide to be a board is planks, and the gap between two is a joint of the one function that lays
  courses, not a pen line. An adze's cut is one triangle of a long, thin `chipped`: the
  light takes it whole.
- **Slate is a kind of its own, and fired tile is not laid.** Every tile on Kurenai is
  modelled, and courses drawn on the sheet under them would be a second roof. A slate's face
  runs back as it goes up to where the next one's foot stands over it, so a look from below
  meets that foot and the sun over the ridge puts a shade under it. A slope is coursed from its
  own eave and up its own fall, however shallow, and what is within ten degrees of level is a deck and has none.
- **A triangle here is wound AGAINST the way it faces**: `paintLayout`'s normal looks inward, so
  what faces the sky has `ny` under 0. Read the other way the slates are all on the soffits.
- **A coat goes where a coat goes**: at a wall's two ends, along its foot, and on some
  houses sooner than others. Evenly scattered it is a pattern. How readily is a backing's
  `gone` and what `coat` adds to it; at a quarter with the rest on top a street is a bombed one.
- **`world/paintLayout.ts` says where a wall ENDS.** A builder cuts a wall up round its
  windows and the merge keeps nothing of it, so the faces of one plane that touch are
  gathered back into one wall (within 4 mm: a ruin's dressed stones stand 12 apart and are no wall, and one set flush with the core behind it is still one stone), laid from its own left end in a stretch of `uv.x` to itself
  (`WALL_STRIDE`), with its NUMBER in `uv2.y` on every vertex. The stretch is a whole number
  of tiles, so the painted bricks and the laid ones are the same bricks. 0 is no wall: a
  round thing, a level face, a scrap under `WALL_KINDS`' least, and every surface that is
  not the world's. A wall past 60 m does not fit a stretch and is laid in world metres.
- **What else is to be known of a wall is a ROW of a table, not a vertex's** (`world/wallRuns.ts`).
  A wall's face is one rectangle however much happens on it, so four corners can say nothing of a
  sill in the middle. Its row holds its left end, its foot, its breadth and the cells its runs are found
  by; the shader reads it by number out of `wallRuns`, a storage buffer in the world
  material's group (`CEL_MATERIAL_TABLES`), which costs none of the sixteen textures. The factory holds
  the words (`setWallRuns`) and `WorldBlocks` uploads them when the map is cut.
- **It breaks where the WATER runs.** Whatever stands 8 cm proud of a wall and is as long as a sill
  sheds at its two ends, and an eave leaks somewhere about every eight metres. Down each run the coat goes
  sooner (`weak`), more bricks and stones have lost their faces (`sunk`), and a stain runs down: a
  faint wash with darker streaks in it, no two one breadth, drawn out to nothing. **Nothing hangs level
  past the end of what it ran off**: a run knows which way that is (`past`), and out there the wet begins
  lower the further out it is, since half of a stain with a ruled top is a stain in mid-air. The ledge
  has to END, too: a window's own bars butt against its jambs and shed nothing (`post`). **The ledges are FOUND, never declared**: an underside of two triangles against a wall's
  plane is one, so a new builder's sill sheds with nothing said, and a corner stone, 5 to 7 cm
  proud, does not. **Nothing runs where a roof stands over it**, by the test that keeps the
  grime outside (`shelterOf`), so a shelf and a mantelpiece are dry. An eave's leak has no edge to
  hug, so its head is ragged and its wash softer than a sill's.
- **It is BLACK over what burns** (`wallRelief.soot`). A fire is found by the colour it is drawn in
  (`EMBER`, `world/burning.ts`), asked of a structure's parts before the merge puts that colour in the
  palette, and never declared: a new builder's coals blacken their own hearth. It takes every wall it
  stands within a metre in front of, from its own top up, and every wall it burns in an OPENING of,
  from that opening's head up. **A MANTEL stops it** (`shelf`): the smoke rises until something over the
  fire stands out past the front of its hearth, is thrown into the room there, and leaves what is above clean;
  a lintel is flush with that front and stops nothing, so a furnace blackens its own and the wall over it. **A wall that is whole in front of a
  fire is not sooted**, or the street side of every chimney would be. It is a run in the same table
  that goes up instead of down (`past` 2), drawn in tongues, in four tones worked into each other.
  A wall with no relief, a hearth's back or a furnace's lintel, still has a number and takes the soot,
  and nothing else. A lantern hangs clear of its wall and leaves none.
- **What a run does to the coat is a WEDGE**, worst a hand below where it starts, so its contours are straight as the coat's are, and its slope goes with it
  (`pull`): the march for a broken edge reads the coat up to a hand away, and one read with the run's
  strength here and not there tears. **A unit's lost face is asked at the unit's own middle**
  (`fallen`), or half a brick has gone and half has not.
- **What is under a pixel goes to its MEAN**: a joint to its share of the course, a brick's
  own tone and lean to none. A wall keeps its value down the whole street, and nothing in
  it crawls. The lean goes first, because the bands make a step of it.
- **It samples nothing.** The world's variant has one texture left and the bumped ground
  none. Over most of a coat the widest noise alone says the coat is whole and the rest is
  never asked.
- **A colour is still what says what a wall is**, so a thing painted a wall's colour is laid
  in courses. Earth that is one thing right through (a kura's, a rammed garden wall's,
  laterite) is `clay` and has none, and a parked car takes a step off any colour the town is
  built of (`kit/city/car.ts`' `coachwork`).

**Does it crawl?** The camera crept 11 mm a frame over nine frames, 1080p, counting pixels
that went up and back by more than 12 of 255: a brick gable at 25 m 0.24% (0.20% without
relief or marks), a depot wall from 10 to 40 m 0.11% (0.26%), a row of mud houses 1.69%
(0.67%), a broken patch of mud 3 m off 2.48% (0.06%), bare laths 2.9% at 4 m (0.5%) and 5.1% at
12 m (1.8%), and the cobbles in the row's shot 2.0 to 2.2%. The count takes in any line a pixel
wide that the creep carries over a pixel, and a gap between laths at 12 m is one. **So boards and
beams are read at a creep under half a pixel**, 2.5 mm: a boarded shed at 5 m 0.53%, against 0.24%
with its painted grain alone, and a townhouse's framing 0.43% against 0.41%. A slate roof at the
full creep is 0.29% (0.28%). Stone and concrete at that small creep: a chapel among grass 1.43%
(1.41%, the grass's), Coldharbour's towers from 50 m 0.20%
(0.09%), a blast wall 0.03% (0.03%). The runs add nothing to it: 0.19, 0.15 and 0.13% on three fronts,
0.19, 0.14 and 0.13% with them dry. Soot adds nothing
either: none on a hearth's sooted stone, and 0.01% on a furnace wall with it or without. A field wall was read
with nothing else in the count and half a pixel of travel in all: 0.26% at 5 m, 0.66% at 8 m and
0.30% at 20 m.

**What it costs**, on the RTX box, the relief alone against the marks without it, one page,
interleaved, lower quartiles: `gpu.frame` at 3840x2160 and render scale 1 rises 0.09 ms down
a street of Sarab and 0.25 ms with a mud wall filling the frame (5.3 ms), and 0.13 ms with
Coldharbour's brick doing so (7.9 ms). The depth is a third of the first two. Plaster filling
the frame costs the same: 0.12 ms for a limewashed house, 0.13 ms for render over brick, 0.16 ms
for a timber frame's laths. Timber is the dearest: 0.46 ms with a boarded wall filling the
frame (10 ms), 0.37 ms with a townhouse's framing and 0.12 ms down a street of it; a slate roof is
0.14 ms. With the frame full of it, dry stone is 0.19 ms, a smelter's blocks 0.25 ms, a blast wall's
concrete 0.25 ms and a chapel's rubble 0.28 to 0.49 ms. The runs are 0.03 to 0.08 ms of any of these, and up
to 0.16 ms with a sooted furnace wall filling the frame. **Read the card's
clock beside it**: a run begun on an idle card read 15 ms for that same wall. Gathering the
walls is 0.12 s of Sarab's build and finding where water runs down them as much again (11,000 walls,
20,000 runs, 1 MB), and less elsewhere. No phone has been measured, and a finger's
machine has it off by default with the marks.

## The rim of a road

A carriageway is a sheet laid a centimetre over the floor, and its edge was a ruled
line between two textures. Nothing there is painted to hide it: **the road's own
fragments are DISCARDED where the ground has come in over it** (`CEL_ROAD_CUT`,
`roadRimIn` in `wgsl/celSurface.ts`), so what shows is the floor, with its own grain,
relief, shadow and light. A colour painted on the road could match none of those, and
the road cannot sample the floor's texture: the bumped ground is at 16 of 16.

- **`uv.x` is the distance in from open ground, metres** (`docs/world.md`), so an edge
  beside other paving is 1.2 and is never touched. A junction's patch lies UNDER the side of a
  road running through it, and so owes that side its rim as well (`RoadJoin.rim`, which is not
  `kerb`): without one it showed as a ruled edge where the road over it had worn away.
- **Blacktop goes a LUMP at a time.** The rim is a Voronoi of lumps `LUMPS` to a metre,
  and each is asked at its OWN middle whether the ground has reached it, so it is gone
  whole or not at all and the outline is the lumps' sides. Asked at the pixel, a bite has
  one depth across a lump and the rim is a row of teeth parallel to the road. Asking at a
  place that is not this pixel needs the rim's slope over the ground, taken off the
  screen's derivatives before the branch — MEASURED, since beside a junction the distance
  runs out over a whole span and does not grow a metre a metre. A dirt track wears in
  curves instead (`roadRim.blocks`).
- **The soil trodden over what is left is `soilColor`, the map's `floorColor`**, and not
  the walls' grime (`wearColor`), which on Sarab is grey beside gold sand. It lies in
  patches that stop at an edge; the pen follows the broken side.
- **Only the rim pays, and it is a surface of its own** (`Build.groundSurface` lays the
  triangles within `ROAD_RIM` and the rest as two): a shader that can discard writes its
  depth late, taken or not, and with the whole road wearing it Sarab's street view paid
  0.33 ms at 3840x2160 where the strip alone pays 0.07. The noise is asked only of a lump
  that could go either way, and past a 0.3 m pixel the rim is its mean depth.
- **A cobbled street has `eat: 0`** and ends in its kerb; it takes the soil only, in a
  variant with no discard in it (`CEL_ROAD_EDGE` without `CEL_ROAD_CUT`).

What each surface does is `CONFIG.graphics.roadRim`. **What it costs**, on the RTX box at
3840x2160: 0.07 ms of `gpu.frame` down a Sarab street, 0.27 looking straight down at a
Coldharbour verge and ~0.45 along it, where the strip is most of the picture and the
crumbled part of it is shaded twice, as road and as floor. No phone has been measured.

## The glow: what the depth share replaced

Before the mask took its occlusion from the frame's own depth, the stock layer's
whole-scene redraw was narrowed three times and an MRT route was spiked. Each
failed on the same thing, and each looked right until it was tested, so they
are kept here rather than re-derived.

### Tried, shipped, and REVERTED — and the predicate was wrong, not the number

`Game.excludeDistantFromGlow` landed this as a per-map range
(`EnvironmentSpec.glowOccluderRange`, 08d1020) and was reverted the same day
(beacd3d) on sight: **lights read through terrain and through buildings at
distance.** Coldharbour and Harrowmead were set to range 0, which excludes every
non-emissive map visual — and the terrain patches are in `map.visuals`
(`terrain-<key>`, `MapBuilder`), so the ground stopped occluding along with the
walls.

**The mistake worth keeping is not the range, it is the PREDICATE.** "Too far
from any emissive to occlude one" sounds obviously right and is geometrically
false: occlusion is a property of the LINE OF SIGHT, not of proximity to the
light. A wall two hundred metres from a lamp occludes it perfectly well when it
stands between the lamp and the eye, and every mesh on the map is between some
camera position and some emissive. Distance-from-emissive cannot express the
question, so no value of the range is the right one — the safe end of it is "the
whole map", which is what the game already did.

That also disposes of the tuning that was done on the way, and none of it should
be re-run: centre-to-centre against surface-to-centre (34 of Coldharbour's 559
visuals excluded at 30 m one way, 140 the other, 508 at zero) was a real
measurement of the wrong quantity.

### Tried a SECOND time, for BODIES rather than the world, and it fails the same way

**A soldier looked like the exception to "the black is load-bearing" and is
not.** The rigs are the largest bucket of meshes in a 24-a-side frame (finding
30), every mesh of one but the visor is a cel `ShaderMaterial` with no
`emissiveColor`, and a body is nineteen small boxes rather than a wall — so
excluding rigs alone, and keeping every wall in the layer, looked like the
version of this that could not repeat the revert above. It repeats it exactly.

**What it was worth, measured on Sarab with the fight held so four arms saw one
scene** (`glow+cull` / `glow` / `cull` / `none`, round-robin, against an A-vs-A
control spanning 12.46-13.05 ms), 48 bodies with 19 of them inside
`bodyDrawDistance`:

| arm | draws | candidates | mesh walk | frame | fps |
| --- | --- | --- | --- | --- | --- |
| none | 1,892 | 2,295 | 2.63 ms | 14.22 ms | 70.3 |
| glow | **1,582** (−16.4%) | 2,295 | 2.61 ms | 13.20 ms (**−7.2%**) | 75.7 |
| cull | 1,892 | **1,686** (−26.5%) | 2.24 ms | 13.61 ms (−4.3%) | 73.5 |
| glow+cull | 1,582 | 1,686 | 2.25 ms | 12.72 ms (−10.6%) | 78.7 |

The two levers are orthogonal — each moves its own counter and nothing else —
and roughly additive. **The glow half is the bigger one and it is the one that
had to go.**

**The test that killed it is the one the first attempt had prescribed since it
was written**, and it took ten minutes: stand an emissive directly behind the thing
being excluded and diff. Staged from the `lanterns` vantage in `deploy` (the
world is held there, so the camera stays where it is put — in `playing`
`updateGameplay` puts it back on the player every frame and the first attempt at
this measured nothing but motion), one bot on the eye-to-lamp line, an A-vs-A
control that came back **byte-identical**, and the lever confirmed applied by a
draw count that moved by exactly −19:

| eye to body | body height on screen | mean abs | worst pixel |
| --- | --- | --- | --- |
| 1.5 m | 1,260 px | 1.899/255 | **254/255** |
| 4.5 m | 420 px | 0.406 | 253 |
| 8.5 m | 222 px | 0.152 | 177 |
| 13.5 m | 140 px | 0.053 | **104** |

It is the lamp blooming through the soldier's chest, and it is obvious in the
frame rather than a number — two yellow blobs sitting on a body that is between
you and the light. It decays with the body's screen AREA and it is still 104/255
at 13.5 m, so **no distance gate rescues it**: tuning one would be this entry's
own "the mistake worth keeping is the PREDICATE" a second time, in a night
village where the failure is exactly the walking-past case a bank of stills
cannot see.

**Rows past 13.5 m in that sweep read zero and mean nothing** — the camera had
walked back inside a building and neither the lamp nor the body was in frame.
Noted because the zeros look like the falloff reaching a floor and are a
staging failure, which is the same shape of mistake as the revert above.

### Tried a THIRD time, in SCREEN space, and it is defeated by the block merge

The two reverts above both narrowed the occluder set in WORLD space, and the
lesson drawn from the first is that they could not: "occlusion is a property of
the LINE OF SIGHT, not of proximity to the light." **A screen-space overlap
test is that line of sight.** A mesh can occlude a bloomed pixel only if it
covers pixels within the blur's reach of an emissive pixel — a projection
rather than a distance — and a wall two hundred metres from a lamp still passes
it while it stands between the lamp and the eye, which is the exact case that
killed the range version. So this was not that predicate retuned.

**WHY, and this is the finding.** After the palette work ("The paint palette",
above), an emissive "mesh" is not a
lamp — it is every emissive fitting in a 48 m block, merged per colour.
Coldharbour's whole visible emissive set in a frozen frame is **five meshes**,
and Hollowmere's sixteen, each with a bounding sphere tens of metres across;
two of Hollowmere's had the camera INSIDE them. A block-sized sphere projects
to most of the screen, so the stamp covers the grid and the test keeps
everything. **The merge that bought half the main pass's draws also destroyed
the spatial granularity any screen-space reasoning about emissives needs**, and
that trade is not recorded anywhere else.

**What this leaves.** An occluder-proxy idea for BODIES is NOT
affected — a rig is per-body and small, so a body's footprint is a body — but
the world half now has three failed approaches rather than two,
and all three failed on the same thing: **there is no cheap way to know which
geometry matters to a bloom, because the only honest answer is a per-pixel
depth test.** That is an argument for moving the emissive into the MAIN pass as
a second attachment and blooming it in post, where occlusion is inherited from
the depth test the frame already does and merge granularity stops mattering
entirely. What blocks that is not the shader — every fragment in this game goes
through hand-written WGSL — but that a scene-wide MRT needs every OTHER
material in the pass to write the attachment too, Babylon's own
`StandardMaterial` included. **That sentence has now been tested twice and it
is exactly right, which was not the expected answer — see the next section.**

### The MRT route, spiked: it WORKS, and the attachment mask is PASS-WIDE

**1. WebGPU allows a pipeline to leave a colour target unwritten, but only if
that target's `writeMask` is 0.** Raw WebGPU, two `rgba8unorm` targets,
attachment 1 cleared to blue:

| case | result |
| --- | --- |
| shader writes both, two full targets | **OK** — a0 red, a1 green |
| writes `@location(0)` only, two full targets | **INVALID** |
| writes `@location(0)` only, `targets[1].writeMask = 0` | **OK**, a1 keeps its clear value |
| writes `@location(0)` only, `targets[1] = null` | pipeline builds, the render PASS rejects it |

The message is `Color target has no corresponding fragment stage output but
writeMask (ColorWriteMask::(Red|Green|Blue|Alpha)) is not zero`. An unwritten
attachment keeps the CLEAR value rather than garbage, which is the half that
makes the idea viable at all.

**2. Babylon emits exactly that form, and the switch is
`engine.bindAttachments(engine.buildTextureLayout([...]))`** —
`webgpuCacheRenderPipeline.js` writes `writeMask: (this._mrtEnabledMask & (1 <<
i)) !== 0 ? this._writeMask : 0`. Put the game's own active meshes into a
two-attachment `MultiRenderTarget` with that layout bound and **the scene
draws**: attachment 0 came back `[20,29,43,255]`, which is Hollowmere.

**3. And the mask is ENGINE state applied per render-target BIND, not per
material — which is the whole finding.** Setting it pass-wide works. Varying it
per draw through `mesh.onBeforeDrawObservable` does NOT: the pipeline for that
draw is already built by the time the hook runs, and the trial fails with the
same `writeMask` error as doing nothing at all. So within one pass there is one
attachment mask, and therefore **either every material in the pass writes
`@location(1)`, or none of them can.**

**And render bundles are keyed on attachment state.** With
`compatibilityMode = false`, a mesh recorded into a bundle for the one-attachment
backbuffer pass and then replayed into a two-attachment pass is
`Attachment state of renderBundles[17] is not compatible with
[RenderPassEncoder]`. Harmless in a spike that adds a second pass; a real
implementation has one pass and would not hit it, but it is the thing to watch
if the main pass ever gains an attachment conditionally.

### The DEPTH-SHARING route, spiked: it WORKS, and it needs no shader changed

The idea sidesteps every wall above. Do not narrow the occluder set and do not
move the emissive into the main pass — instead draw ONLY the emissive meshes
into the glow buffer and take the occlusion from the main pass's own depth
buffer, which already holds exactly the answer at exactly the right
granularity. `RenderTargetWrapper.shareDepth` is engine-agnostic in 9.19.1 — a
plain `_depthStencilTexture` reassignment — so WebGPU needs no override.

Hollowmere, the `lanterns` vantage, render scaled to 480x270 because depth
sharing REQUIRES matching dimensions and a full-resolution readback per trial
is not worth the wait. An emissive-only buffer holding the frame's 20 emissive
meshes against the 204 the layer draws today:

| arm | lit pixels |
| --- | --- |
| its OWN depth, freshly cleared (nothing can occlude) | 1,672 |
| the main pass's depth, SHARED | **926** |
| shared, with the depth test INVERTED (the control) | 748 |

**926 + 748 = 1,674, against the 1,672 the unoccluded arm drew.** The normal
and inverted tests partition the set exactly, which is what says the depth is
being read per PIXEL rather than approximately — a control worth copying,
because "fewer pixels" on its own is also what a broken render looks like.

### What it measured when it landed

**The frame, a live round, uncapped headless, fresh page per arm:**

| map | stock | landed | saving |
| --- | --- | --- | --- |
| Coldharbour | 9.45 ms | 7.60 ms | **1.85 ms, 19.6%** (106 -> 132 fps) |
| Harrowmead | 10.55 ms | 8.25 ms | **2.30 ms, 21.8%** (95 -> 121 fps) |
| Sarab | 13.40 ms | 10.55 ms | **2.85 ms, 21.3%** (75 -> 95 fps) |

Both arms of every pair agree to within 0.3 ms (9.4/9.5, 7.6/7.6, 13.4/13.4),
which is far tighter than this box's usual spread and is what makes a ~20%
reading believable at all.

**The picture: 36 frozen vantages across Hollowmere, Coldharbour and Greyfen —
three committed diff vantages per map at four yaws each — worst mean
0.0258/255, worst pixel 90, and zero page or console errors on every map.**
Two poses came back exactly 0. For scale, the paint palette landed at 0.19 to 3.26
("The paint palette", above).
The residue is the blur resampling at full resolution rather than half; it is
not occlusion, which the spike proved separately by showing the normal and
inverted depth tests PARTITION the emissive pixels exactly (926 + 748 against
1,672 unoccluded).

### The palette, ours: the mask (X3.6d) and the main pass (X3.6e)

**The merged world's lit windows, lenses, embers and signs are drawn by OUR
renderer, in the main pass and into the glow's mask, in every round, and
no mesh is made of them** (since X3.7b; `render/WorldBlocks.ts` for the
frame, `render/WorldGlow.ts` for the mask; `BABYLON_EXIT.md` X3.6d, X3.6e), and
everything else in the mask is ours too — the bodies, the effects, the fire's
twin and the viewmodel — `GlowPass` drawing
nothing there since its mesh path went at X5.3d. There is no Babylon
draw of the palette left anywhere since X3.7c — its Babylon stages and mask
twin, which no round and no editor build drew any more, are deleted. The mask is the depth
share carried one step further, and it rests on the same tie: a mask draw
writes no depth and tests LEQUAL against the depth the main pass wrote, so it
lands exactly where that pass's draw of the same vertex landed — since X3.6e a
draw of OURS, by the same vertex module.

- **The mask is our renderer's since `BABYLON_EXIT.md` X5.4e**
  (`FrameTargets.mask`, `Renderer.recordGlowMask`): its texture, its clear, its
  borrowed depth and its blur, which `CelInk` reads. Until then it was
  `GlowPass`'s (rule 5), ours drawing INTO its pass, as into the main pass,
  through the same seam items (`FrameHost.queue`, `passIs` against
  `GLOW_TARGETS`).
- **Where in the mask: FIRST, right after the clear.** Until X5.4e `GlowPass`
  announced the pass from inside its own clear observer
  (`onMaskOpenObservable`): WebGPU's `clear()` ended whatever pass was open and
  began the mask's at once, after Babylon had built the mask's list and before
  it had queued any of it, every frame, whether or not its own list held
  anything; since X5.4e our renderer records the pass and draws first in it,
  the same place. Three other places were rejected then: a rendering group's
  hook (an EMPTY group is never visited, and group 0 of the mask often was
  once the palette was ours), the target's after-render (ours would land after
  the blended mask draws and paint over a tracer or a fire), and a second
  observer on the clear (order between two observers is a race, the class of
  bug X3.2's seam was written to end). First is also the order Babylon kept:
  the palette drew in its OPAQUE queue, ahead of every blended mask draw. With no depth written, order
  matters only where two mask draws pass on one pixel; what is left is a
  coplanar opaque emissive tie, which the mask's readback measures
  (`BABYLON_EXIT.md` X3.6d).
- **Where in the main pass: FIRST inside `WorldBlocks`' one
  `"beforeAlphaTest"` draw** — the palette, the blocks, the scatter, then the
  landform. Babylon drew the palette in its opaque queue, which in group 0 is
  sorted front to back by bounding-sphere distance and drawn AHEAD of every
  draw of ours. The depth test is LEQUAL with depth written on both sides
  (ours: `PipelineCache`'s `depthWrite ?? true`, `depthCompare ??
  "less-equal"`; Babylon's `EmissiveWorldMaterial` set no `depthFunction`,
  so the engine's LEQUAL, culled back faces, wrote depth, was opaque, and its
  `zOffsetUnits` was the bias), and under LEQUAL at an EXACTLY equal depth the
  LATER draw wins ("Our renderer's frame", above). So what a palette
  surface can tie with, and how each tie goes:

  | partner | who draws it, when | bias | tie before | palette FIRST in ours | palette after the blocks |
  |---|---|---|---|---|---|
  | its own block's walls, mullions, slab edges, sign boards; the landform; the scatter | ours, after Babylon's opaque queue | 0 (roads -8) | the block wins (drawn later) | the block wins: **no change** | the palette wins: **flips** (X3.3a's residue class: lit-window quads against mullions) |
  | a `backed` pane (opaque, Babylon's opaque queue) | Babylon | -16 | decided by the bias | the bias decides: no change | the same |
  | the over-glass palette in front of a backed pane | — | -24 = glass -8 | the palette wins by 8 units | the same | the same |
  | see-through glazing | Babylon, blended, writes no depth, transparent list | -16 | after the palette either way | no change | no change |
  | a bullet mark | Babylon | -14 | the bias decides | no change | no change |
  | any other Babylon opaque mesh in group 0 (bodies, hulls, flags, water, debris) | Babylon | 0 | the front-to-back sort | **the palette now wins an EXACT tie** (it draws after the whole queue) | the same |
  | palette against palette | one draw a bias, in the cull's scan order (near band, then cluster), where Babylon sorted per mesh | 0 / -24 | — | only coplanar palette quads from two different blocks could differ: none known | — |

  First keeps "the palette before every surface of ours", so every tie with
  our world resolves as it did; it stays at `"beforeAlphaTest"`, ahead of the
  turf and the sky (an ember on the floor under turf keeps its order); and
  it needs no second `FrameDraw` — the order between two draws at one point is
  their registration order, which is fragile. Rejected: after the blocks
  (flips the X3.3a tie at every lit window), and at `"opaque"` (past the
  alpha-tested list). The two residues it leaves — an exact tie
  with an unbiased Babylon opaque mesh, none of which is coplanar with a
  palette surface by construction, and palette against palette across two
  blocks — moved no pixel of the bank (`BABYLON_EXIT.md` X3.6e).
- **What: the MAIN pass's own view of the culls, for both passes**, no cull of
  their own. The palette's clusters are cut LAST, inside the count the main
  view culls (the held casters' tail behind them went at X4.4d), so the main cull
  writes the palette's survivors into its index buffer every frame; the main
  pass draws them FIRST whenever the map has a palette (`WorldBlocks`'
  `draw`), and the mask draws them through `WorldBlocks.glowView`. **They are never
  SIZE-GATED** (`LIGHT_SOURCE`, which was `PASS_GLOW` until a `noGlow`
  palette surface became ours at X3.7b), in either pass: Babylon never gated
  an emissive mesh (`WorldCulling`'s `glows`), and a lamp lens a few pixels
  across is what a bloom is for.
- **The reach: the CELL's box, because in the main pass past the fog is the
  SKY.** Every palette surface is cut with its cell's reach box
  (`WorldCulling.reachBoxOf`, by its block) — the box every block surface of
  that cell gets, and what Babylon's candidate was offered by. X3.6d
  held the palette with `NO_REACH` (as every HELD surface), and for the MASK
  that was harmless and still is — a cluster past the reach is past the
  emissive fog band's end, where the mask's pixel is the clear's own
  `(0, 0, 0, 1)`. In the MAIN pass that pixel is `fogColor` at alpha 1 with
  depth written: against the landform, fogColor-on-fogColor, but against the
  SKY's gradient a change, and a coverage and a depth the frame never had.
  So the box. The cell box is also no farther than any triangle in it, so
  the lamps' atlas — which culls by a reach to the cluster's block box —
  culls a palette cluster past a light's range rather than drawing it for
  the face's far plane to clip: the same verdict, as a taken block's already
  was. The world's maps cull by no reach and a probe's bake by a surface's
  sphere, so neither reads the box. The bank's two moved rows at X3.6e are
  the reach's HYSTERESIS, which is Babylon's walk's alone ("Block
  visibility", under its class table).
- **How: the bake's program in the main pass, the mask twin's in the mask.**
  The main pass draws with `emissiveWorld(FRAME_TARGETS)` — the body's
  non-`GLOW_MASK` arm, fogged toward `uniforms.fogColor` over the radial
  distance to `uniforms.camPos`, alpha 1 (the coverage exception, kept) — one
  pipeline a bias (`bias === 0 ? undefined : { depthBias: bias }`: back faces
  culled, depth written, `less-equal`, no blend, Babylon's material state),
  and `PipelineCache` keys on the spec, so it is THE pipeline a probe's face
  draws with: asked once at the cut (`WorldBlocks.mainPalette`) and reused by
  `probeView`. Its group 0 is the main frame (`camPos` and `fogColor` the
  factory's, the same values `updateCamera` and `setFog` gave Babylon's
  material until X3.7c). The mask draws with `emissiveWorld(GLOW_TARGETS, true)`: the one
  body under `GLOW_MASK`, one pipeline a bias, no depth written,
  `less-equal`, back faces culled, no blend. The two vertex modules are one
  text with the same defines, so `PipelineCache.module` hands both the same
  `GPUShaderModule`: the mask's tie is ours against ours, which closes X3.6d's
  driver-rounding risk (harden with `@invariant` on the position if a texel
  ever drops on some GPU). Group 1 is the palette material's block laid out
  for the mask's variant, `glowColor` LAST, so the main and bake program reads
  a prefix of the same buffer and one bind group serves all three.
- **Who decides: `Game` what blooms, the handover who draws.** `GlowRules`'
  two questions are stated once each (`glowAdmits`, `bloomColour`) and PULLED
  by `WorldGlow` once a frame, the colour written to a block only when it
  moved. The mask's VERDICT is made in a renderer prepare as the main pass
  begins — the world held, its pipelines built, the rules admitting group 0,
  every palette group drawable — and a frame it is not ours is a frame with NO
  palette bloom, never Babylon's: the palette is no candidate, so it is never
  ACTIVE and never in `GlowPass`'s list. That is the class of a block group's
  hole in the main pass (a pipeline compiling, a texture unpublished), and the
  warm-up covers it. On the kit screen nothing blooms the palette, as before.
- **There is no going back** (X3.7b). The palette is ours at the TAKE,
  surface by surface (`BlockHandover.onSurface`): held with its slots for
  every pass of ours, its main pass ours whenever there is one (the switch
  that said so, `setPaletteMain`, was only ever set true and went at X3.7c),
  and the mask handed its world whenever a surface of it glows. **`noGlow` is read PER SURFACE**: a surface marked
  so keeps `PASS_GLOW` off and is cut into a palette group of its own
  material (`WorldBlocks.paletteGroup`), since the mask draws a group whole
  — it is still a `LIGHT_SOURCE`, which no size gate drops (the cull's bit
  that shared `PASS_GLOW` until the two meanings came apart here) — and
  the mask asks its pipelines only for the groups it DRAWS (`glowView`), so
  a bias only a quiet group carries compiles no mask pipeline that could
  fail the world for a pass drawing nothing with it. A
  palette surface the handover cannot hold is REFUSED; a refused main pass,
  a refused MASK pass (`Renderer.onGlowMaskRefused`, which `WorldGlow` tells
  the failure it was handed with its world), a mask view it could not make,
  a failed mask pipeline and a failed MAIN-pass palette pipeline
  (`WorldBlocks.onPaletteFailed`) each fail the world (`Game.worldFailed`) —
  no pass latching anything (X3.7c deleted `lose`, `onLost` and `broken`).
  Until X3.7b each of them handed the palette's main pass and mask back to
  Babylon together (`claimPalette`, `dropPalette`), a single `noGlow` among
  them, and a loss mid-map compiled Babylon's main material and its twin IN
  the round — one frame's hitch (7.8 ms of CPU on Coldharbour against 3.9
  steady) — on a path no shipped map took. The map editor's build took nothing.
- **What it cost and saved** is `BABYLON_EXIT.md` X3.6d's and X3.6e's record.
  The palette is 6,864 + 11,292 triangles at two biases on Coldharbour, 22,378
  on Hollowmere and 10,020 on Cinderhaven, read at the install; ours draws it
  in one draw a bias in each pass (two on Coldharbour, one elsewhere), and
  Babylon's main pass loses every palette mesh it drew (Coldharbour's
  vantages, 173 draws over nine rows).

## Impacts: the one pooled effect that reads the world

`CombatFx` throws three pools — tracers, sparks, and the **impact disc** (the
tracers our renderer's since `BABYLON_EXIT.md` X4.4b, the other two Babylon
meshes until X4.6: "The pools, ours"),
which is the half a sphere could never do. A spark has no orientation; a disc
lies on the face the round was thrown from, using the surface normal the wall
pick already computed and used to discard.

What each kind looks like is a table in that file (`IMPACTS`), because art
constants live with the code that draws them — the two hex colours it replaced
were literals on the same line. Stone gets the old grey spark plus a small pale
bloom; earth gets **no spark at all** (dirt does not spark) and a bigger, duller
disc; flesh gets the spark and **no disc**, because a hit on a body must not put
dust on the world, and there is no blood anywhere in this game — this is not the
pass that would introduce it.

Three constraints hold it together, and undoing any of them is silent:

- **`DOUBLESIDE` is geometry, never a material's culling.** `getEmissive` caches
  one material per colour and this pool shares those materials with the sparks
  (and, while they were meshes, the tracers), so while they were Babylon's a
  `backFaceCulling` flipped here flipped for every effect in the game. A key of
  ours carries no culling at all (X6.1c's review): the pool's draw states its
  own.
- **The pool is `noGlow`**, which the glow reads per mesh every frame — without
  it every dust disc blooms like a lamp. It once held only because `CombatSystem`
  was built before a one-shot exclusion scan; there is no scan any more.
- **The disc gets its fog fade for free from `mats.getEmissive()`**
  (`EmissiveFog`'s curve, our fade program's since X4.6e, `shaders/wgsl/fade.ts`),
  which is the whole reason it is an emissive mesh rather than
  a hand-rolled material. A dedicated unlit dust shader would owe the fade
  itself, and the obvious alternative — a particle system — is forbidden
  outright: `docs/grenades.md` names per-shot effects as exactly what that rule
  exists for. The ground puff is therefore tuned dim rather than glowing.

**The impact rides the tracer, and so does its sound.** Both are spawned when
the streak's head arrives rather than when the damage resolved, which is the
ordering `CombatFx`'s header calls load-bearing: an impact seen or heard
before its round gets there is what makes a slowed tracer read as fake. One
`spawnImpact` raises all three so the picture and the noise cannot drift apart.

## The sky

Everything overhead is drawn in code, whole, for every pixel of sky on every frame: a layer
of painted cloud over a map, and what is behind it. `src/systems/Sky.ts` stands it from the
map's `SkySpec` and owns every value of it, `render/StormSkyDraw.ts` draws it, and nothing of
it is a mesh or a picture. A map asks for one of four: "The storm", "The moonlit night",
"The eruption" and "The fair sky", below. The first is the machine the other three are.

- **It is one triangle at the far plane, at `"afterSurfaces"`** ("Our renderer's frame"):
  behind every opaque surface, so only the sky that shows is shaded, and ahead of everything
  that writes no depth, so the turf, the ash, a tracer and a capture marker all lie over it.
- **The rim and the sky's foot are a contract.** The foot is the haze the rim is fogged into
  (`hazeToward`) and has nothing else in it for a few degrees; `Ridge.ts`'s `MIN_SLOPE` is
  what keeps a crest above that.
- **It writes coverage 1**, so the ink draws no line on it, and it is in no reflection bake
  and no glow mask: a sun and a moon carry their own light.
- **`Game.applySky()` no-ops when the environment object is unchanged.** The map is rebuilt
  every round and the sky is not, so its clouds go on from where they were.
- **What it needs is waited for under the building card, by name** (`StormSkyDraw.ready`,
  handed to the warm-up beside the round's declared list by `Game.beginWarmup`): its two or
  three pipelines and two tiles made on the GPU, each made again only for another light. The
  tiles are why it is a promise of its own: `PipelineCache` counts compiles and nothing else.
  It draws only off its OWN tiles, never the last map's, whose strokes face another light.
- **A sky that cannot be made is the round's failure** (`StormSkyDraw.onFailed`, wired at the
  install to `Game.worldFailed`; the console's with no round standing), as any other draw of the
  world's is. It is the map's and not the session's, so the next round asks for it afresh.
  The ash over a crater is drawn by a program of its own, installed on a map with a crater alone.

**The sky owes a state with no map NOTHING, and is not drawn under the photograph
at all** (`docs/states.md`, "The menu sits over no view at all", has the windows it shows
in). The draw's `Active` asks whether a map is standing (`Sky.setStanding`, from
`Game.installMap` and `teardownMap`), so the menu does no work of ours. What shows through is
the frame's clear colour (`SceneFrame.clearColor`), set at the boot from the boot map's
`skyColor` (`applyClearColor`) and after a round the last map's.

### The clouds' shadow on the ground

The layer is laid out in real metres, so a cloud between the map and the light really does
stand in the light's path, and the shadow a player stands in is the cloud they see over the
sun. A pass of the sky's own draws it every frame (`STORM_SHADOW`, `wgsl/stormSky.ts`) into
`Sky.cloudShadowMap`, and `celCloud` (`wgsl/chunks.ts`) is how every lit surface reads it.

- **A lookup in KEY space, not a shadow map.** A point's key is where its ray
  toward the light crosses y = 0 (`p.xz - s.xz * p.y / s.y`), so one 2D field
  answers for a roof and the street under it alike.
- **What is stored is a FIELD, not coverage**: 0.5 on a cloud's outline, rising
  inside. A texel is metres across, and bilinear interpolation of a smooth field moves
  the 0.5 contour smoothly where coverage would be a staircase at the texel's scale.
- **The edge is a PENUMBRA, not a cel cut.** It was cut one pixel wide with
  `fwidth` like every other edge, and a hard line sweeping across the whole map
  read as a wipe rather than weather. The map's `shadow.soft` is a half-width in
  field units (`cloudShadowRay.w`), and `fwidth` stays its floor so a far edge never
  aliases. The surfaces, the shafts' march and the GI trace all take the same band.
- **The field covers the play square and `CONFIG.sky.storm.shadowReach` past it**, at a
  fixed 256 texels, and its last twentieth fades to lit, so a shadow runs out rather than
  stopping on a straight line. It is REDRAWN every frame and never on a clock, or its
  outline would move in steps.
- **RED alone is the shadow.** The green of the same texture is the beams ("The storm").
- **It MINS with the shadows and never multiplies**, and the map's `shadow.lit` is a floor
  above the maps' own 0.15: a wall's shadow under a cloud's is the same shade as
  either alone, and a cloud's shadow is the whole street rather than one side of
  it — at the maps' darkness a passing cloud turned a village to night.
- **In the cel shader it joins AFTER `giFarShadow`**, because past the shadow
  map's window that function REPLACES the map's answer with the probes' sun
  test; joined before it, a cloud's shadow stopped at the window's edge. The
  foliage's translucency takes it too. Grass and water take it beside their
  `shadowVisibility`, and water's glints are all gated by that same value.
  **The shafts take it per march step** (`cloudLitAir`, derivative-free for
  the loop), so a beam stops where the ground under it goes into shade.
- **A reflection bake HOLDS it off** (in the bake's own frame,
  `fillBakeFrame` through `ShadowBindings.fillFrame(out, true)`): a cube is
  baked once and the shadow moves, so one caught in a bake would stay painted into
  every pane and pond for the round. The near BEAMS in the fog are held off there too, for
  that reason and because they are laid round the player's eye and not the probe's.
- **The texture is one more sampler on every cel material, and the bumped
  ground variant is now at 16 of WebGPU's 16 sampled textures per stage** — two
  ground textures, six shadow samplers (the near cascade took the sixteenth),
  the foliage map and seven irradiance textures. A seventeenth is a bind group
  that fails to build and a draw silently lost, so the next texture any cel
  variant gains owes a PACKING first — the irradiance volume's seven are the
  obvious candidate.
- **The BOUNCE takes it too, at the hit and not at the probe.** A traced ray
  lights what it hits with the sun (`giTrace.ts`'s `radiance`), and that sun
  is scaled by `cloudLitAt` — `cloudLitAir` to the letter, read off params rows
  13 and 14 with the field bound into the trace pass alone — so a wall under a
  cloud hands on the key it is actually lit by. It reaches the volume through
  `LightingView` (`cloudMap`, `cloudArea`, `cloudRay`) beside the key itself,
  the UNHELD area, because a reflection bake's hold is about the cube. It
  follows the drift a sweep late (about a second), which at a few metres a
  second is inside a probe's spacing.
- A map that states no sky turns the whole term off (`cloudShadow.w` = 1), and so does a
  `shadow.lit` of 1, which is the eruption's: it is lit from below. It has no beams either
  (`shaft.strength` 0), and under a sky with neither the pass is not drawn at all.
- **In a server's match the clouds are carried by the AUTHORITY's clock** (`Sky.update`'s
  `clock`, `Connection.now` in seconds, as the lightning is), so every client
  stands its clouds — and their shadows — in the same place, and two players
  cannot disagree about who is in shade. In the page's own it counts `dt`.

### The light shafts

`Volumetrics` (`src/shaders/Volumetrics.ts`) is the game's ONLY light-shaft
effect. It raymarches the air: step along each pixel's view ray in world space,
ask the moon's shadow map whether each step is lit, weight it by a height-falloff
haze density, and add the sum back into the frame through a Henyey-Greenstein
phase function. It is bounded at the near end by the camera and at the far end by
whichever comes first — the geometry the frame already drew (its depth) or the
edge of what the shadow map knows.

**IT REPLACED A SCREEN-SPACE PASS AND THAT PASS IS GONE.** `GodRays` accumulated
bright pixels along a line toward the moon's projected position, so its luminance
threshold WAS its occlusion test, it could only draw a beam whose source was on
screen, and it was detached outright for 22 of 24 bearings on a level sweep. The
march needs none of that: the light does not have to be in frame and neither does
the occluder, which is what buys a shaft through a doorway seen side-on or a bar
of light down a street with the moon behind you.

**One mechanism and not two.** The old pass was not kept as a cheap rung, because
two shaft mechanisms means two sets of per-map numbers, two calibrations and a
frame whose look changes with a quality setting rather than only its fidelity.
The player's ladder is `off / low / medium / high` and it is the same effect all
the way down — see `Settings.volumetrics`.

### What it costs, and the caveat on that number

**This table predates two taps every march step now pays** — the bodies' shadow
map (c81fd76) and the clouds' shadow field (2fee69c), both `min`ned into each
step's light — and has not been re-taken since either.

Measured with `?gpu` at 1920x1080, headless uncapped, three interleaved passes of
8 s, camera on the moon so both arms are at their most expensive. GPU `frame`,
against the shafts' own 32 taps:

| rung | taps | Hollowmere | Cinderhaven |
| --- | --- | --- | --- |
| low | 8 | -0.036 ms | -0.033 ms |
| medium | 16 | -0.010 ms | -0.019 ms |
| high | 32 | +0.233 ms | +0.070 ms |

CPU `tick` did not move on either map in either direction, which is the whole
design: the march builds nothing, walks nothing, adds no draw to the scene, and
every input it reads was already computed for something else — the depth image is
the frame's own (`FrameTargets.depth`, shared with the ink and the blur), and the shadow map and its
matrix are `ShadowSystem`'s, published to the cel materials whether this exists or
not. That matters on a frame that is draw-call bound with the GPU at 25-30%
("Why the frame is draw-call bound", above).

**The table is worst-case to worst-case and does NOT say this is free over a
round.** The old pass cost nothing whenever the moon was off screen; this one is
attached always, because that is the point of it. Read the average as roughly the
whole pass — about 0.75 ms of GPU.

### The three things a reader must not get wrong

**The rung is a SAMPLE COUNT and not a resolution.** A pass under the render size
renders the chain's whole image into a smaller target and every pass after
it reads that target — so a half-res march is a half-res FRAME. Scaling the march
itself needs a render target of its own plus a depth-aware upsample; the
measurement above says the taps are not what this costs, so that structure has not
been built. The count is a WGSL `const` interpolated per rung, so **each rung is
its own compiled shader** and a rung change is a REBUILD of the CPU half
(`Game.setVolumetrics`), not a uniform write — and, since the march is a stage
of OUR post chain (X5.2c2: its program as Babylon compiled it,
`shaders/wgsl/volumetrics.ts`), **each rung is a STAGE of its own**, every one
declared when the chain is built (`volumetricStages`), so a rung changed in play
compiles nothing. The stage is drawn only once `Game.syncVolumetrics` has
latched every input present, as the pass used to be attached — the same frame
for a pass a rung change has just built, so only the session's first render,
before the frame's depth exists, has no shafts, as before. **Its three maps are bound as OUR renderer holds
them** (`ShadowBindings`' pattern: the same texture, through its owner's view and
sampler) — a shadow map's own or the lit texel where it is off, and the clouds'
field, ours since X5.4d (through the host, with the host's sampler, until then).

**The reach is the shadow window's HALF side.** `EnvironmentSpec.lighting
.shadowWindow` is a square centred on the player, so from the eye there is only
`frustumSize / 2` of shadow information in any direction — 55 m on the default
110 m window. Past that `shadowAt` answers "lit", exactly as `celShadow` does for
a surface, and the same `edgeFade` ramp is used so the air and the floor under it
stop knowing together. A map that raises its shadow window gets a longer march for
free and pays in texel density exactly as its shadows already do.

**CHARACTERS OCCLUDE, THROUGH A MAP OF THEIR OWN.** They did not when this
landed, and the reason was never that rigs are expensive to draw: the world's
depth pass re-renders only when its texel-snapped focus MOVES, and one animated
caster in its list turns it into a per-frame redraw of the village. So the
answer was a second map rather than more casters in the first —
`systems/BodyShadows.ts`, one draw call whatever the roster — and `shadowAt`
asks both volumes and takes the `min`.

**The two windows are deliberately different sizes**, and that asymmetry is the
point rather than a compromise. The world's is the map's `shadowWindow` (110 m
by default) and the bodies' is 48, so a beam is cut by walls for the whole march
and by bodies only within 24 m of the eye. That is where a body cutting a shaft
is worth anything: at 40 m a soldier is a smudge in haze and the cut is a few
pixels of noise.

**What is left unoccluded is the LOCAL PLAYER**, who has no rig in first person,
and a flying hull high enough to throw its shadow outside that window. Neither
is a regression against the screen-space pass, which could not see an off-screen
occluder at all.

### The map's own air

`SkySpec.air` (`{ density?, intensity? }`) are MULTIPLIERS on
`CONFIG.graphics.volumetrics`, both 1 by default, so a map that says nothing gets
the config's night village. Multipliers rather than absolutes is what lets the
base be retuned without walking six files.

**The six shipped values were carried over BY RATIO from the screen-space pass and
are not tuned against the march.** Each map's old `rays.intensity` as a fraction of
that pass's own default — how much shaft this map wanted relative to the night
village — is the half of the old pair that still means something. The other half
was a luminance threshold, which a march has no use for: it is gone, not
converted, and with it every bracket argument that used to sit in the map files
(Coldharbour's `fogColor`/`mistColor` luma pairing, Greyfen's measured margins,
Sarab's `glint` ceiling). Those numbers were kept where they are also the right
look, and their comments now say which. **Greyfen's 1.54 deserves the least trust
of the six** — its original argument was three failure modes of the old
accumulation (a small source, a canopy eating the walk, `decay` running on blocked
taps) and not one of them exists in a march.

**The phase function reads the KEY LIGHT and not the sky's.**
`Volumetrics.setLightDir` takes the negated `EnvironmentSpec.lighting.direction`,
which is the light whose shadow map it marches. A night over a crater is lit from a
PLACE, and its air is still lit from where the shadows fall.

**THE SHAFTS ARE SCREENED ONTO THE FRAME AND CAPPED AT THEIR OWN COLOUR, and that
is what made thick air affordable.** They used to be ADDED: `scene + tint * s`. On
Harrowmead, tuned thick enough for a beam to show through the ash rows at eye
height, the whole sun quarter of the frame clipped to white, and white is the
wrong failure for a golden hour — each channel clips on its own, and the gold is
exactly the ratio between channels that clipping throws away. So the march's result
is now capped on its brightest channel (`raw / max(1, max(raw))`, which keeps the
hue) and screened: `scene + lit * (1 - scene)`. Against a dark trunk or a shadowed
wall that is the whole of the light, which is where a beam is SEEN; against the sky
beside the sun, already near the top, it is almost nothing. **A saturating curve
(`1 - exp(-s)`) was tried first and was worse the other way**: it squeezes every lit
tap toward one value, so the gap between a beam and the shadowed air beside it —
the only thing that makes a beam a beam — closed into haze. For thin air all three
forms are the same number, so a map whose shafts were already faint is unmoved.

**`anisotropy` is held below what real haze measures, and the constraint is the
8-bit chain.** Every target of the post chain is `rgba8unorm`, so whatever
the forward lobe returns has to fit in the same 0..1 the village is drawn in —
there is no tonemapper downstream to pull a highlight back. Off the phase
function: g 0.68 is **54x** brighter looking into the light than across it, which
is either a white screen forward or nothing at all sideways, and no exposure is
both. 0.55 is 16x, which an LDR frame can hold at both ends. Raising it is what an
HDR chain would buy.

### The storm: one layer of cloud, and the light that comes through it

`SkySpec.storm` puts one heavy, broken layer over the map. Greyfen is the map that has it. `shaders/wgsl/stormSky.ts` is the
layer, `shaders/wgsl/strokes.ts` the strokes it is painted in, `shaders/wgsl/haze.ts` the
air under it, `render/StormSkyDraw.ts` the draw, `Sky` the owner of every value, and
`CONFIG.sky.storm` and `CONFIG.sky.strokes` the numbers.

**It is drawn whole, for every pixel of sky, on every frame, and nothing is kept from
one frame to the next.** A panorama repainted on a clock and cross-faded was tried and
refused: it is soft by design and it jumps at every handover. What a frame reads is two
tiling squares made on the GPU once a session, one of noise (`stormTile.ts`) and one of
brush strokes (`strokes.ts`), each at several sizes slid down the wind at its own rate. The
layer drifts because the readings slide, and its clouds change shape because they slide
apart. The slides are taken in turns of the tile on the CPU, in doubles: a match's clock is
large enough that a shader's floats would step.

- **It is a sheet over the MAP**, 1400 m up, over a ground that curves away so that it
  comes down to the horizon.
- **It is torn low down on the light's side, banked along the horizon and closed
  overhead** (`openedAt`), by where each place on it is seen from. The beams ask the same
  function of the same place, so what is seen as a gap is what lets light through.
- **Its shadow is a pass into `cloudShadowMap`**, redrawn every frame ("The clouds' shadow on
  the ground").

**The cloud is PAINTED, because the smoke under it is drawn.** An explosion is flat tones
with torn edges and an ink line (`docs/grenades.md`), and it goes up into this sky: against
soft vapour, however good, it looked pasted on a photograph, and that is what the first
version of this sky was. Drawing the cloud as the smoke is drawn, in lit lumps, was tried
and refused as well. The two are one PAINTING and not one drawing: a cloud has strokes and
no line, smoke has lumps and a line, and they share their colours. `reference-media/new-sky.jpeg`
and `volcano-blend.jpeg` are what that was judged against.

- **One edge of a stroke is crisp and the other is soft**, the crisp one to the light
  (`strokes.ts`, G). All soft is a photograph and all crisp is camouflage.
- **The tones are near one another**, laid coat over coat from great strokes to small, and
  the bright ones are only the rims that face the light.
- **An edge is torn only beside an edge, and by as much as it is steep.** Tearing laid over
  the whole tile leaves specks in the open and holes in the slight rises, and a player called
  it paint thrown at a canvas.
- **Small strokes gather along the great ones**, so a cloud's middle is at rest.
- **The strokes sweep to one side past the map** (`strokes.sweep`). Straight, they all run to
  one point, and looking down them each is squeezed from a streak to a drip. So a change here
  is looked at ALONG the strokes, both ways (155 and 335 on Greyfen), and at several moments
  of the drift: from the side everything is flattering.
- **What the sheet is thick and thin in runs as the strokes do** (`strokes.banks`): a round
  bank shows through them as a hole.
- **The bearing is the map's** (`CloudLayerSpec.strokes`), near enough across its light.
- **The tile is sixteen bits a channel**, 43 MB with its chain and 11 on the light sky: in
  eight an edge crossing a slow rise is a saw.

**There are two sets of beams, by how far off they are, and that is the rule here.** What
stands kilometres away goes along with a walking eye, as the moon does; what stands
between the eye and a tree cannot. One fan by direction alone was drawn over both at
first, and a player found it by strafing: the beams went along with them while the trees
the beams crossed stayed where they were.

- The **FAR** beams come through the sheet's own gaps and are drawn on the SKY only,
  behind the mist.
- The **NEAR** beams are columns down the light, standing at places on the map and
  creeping with the wind, gathered over the band the map's fog fills. They are the only
  ones drawn over anything that stands on the map. Stepping sideways at Greyfen's
  north-west spawn moves them as something 56-59 m away.
- **Anything drawn in front of the world has to move like something in front of the
  world**, so a change here is tested with a side step and not only standing still.

Every beam of one far light meets the others at that light, so either set is a picture in
ANGLES ROUND THE LIGHT: two fans, each 1024 texels round by 32 out and cut into four
strips, laid by the shadow's pass into the GREEN of its texture. That packing is why the
beams cost no texture, on a ground variant that has none to spare.

**The fog is `hazeToward(ray)` and never `fogColor`**, in every shader that fogs: under a
storm the far air is warmer toward the light and darker up against the cloud, and has the
near beams in it. The sky's foot is made of the same function, or a far palm would stand
in a different air from the sky behind it. On a map that states no sky it returns `fogColor` to
the bit and reads no texture.

**The fog has to be darker than the beams.** A pale mist along the ground keeps soldiers
easy to see and washes the beams out; it was tried, and looked lit from nowhere. The dark
one costs contrast past 34 m (a soldier stands 6.8 off what is behind them, in Lab, where
the clear morning gave 11.4), which is accepted on this map by its owner's decision.
Turning the canopy's own shafts up (`sky.air`) is not the way to more light: it draws no
more of them and bleaches everything toward the sun.

**A phone draws the same picture off tiles half the side, and its beams in fewer steps**
(`STORM_LITE`: any page whose pointer is a finger, or `?skylite`). Cost at 2560x1600 on a
desktop card, sky, shadow and both fans: 0.2-0.3 ms with the cloud soft, and painting it added
at most 0.12, facing the light, and nothing overhead. A phone's own reading is owed
(`FINDINGS.md` 77).

### The moonlit night: the same sheet, thin, over a sky with a moon in it

`SkySpec.moonlit` is Hollowmere's. It is the storm's machine — the sheet, its noise tile
and its drift, the shadow's pass, both fans of beams, `hazeToward` — with another surface
(`shaders/wgsl/nightSky.ts`) and its own numbers (`CONFIG.sky.moonlit`). Its cloud is
PAINTED in the storm's strokes, by every rule above, with the night between them; its
smoke has colours of its own (`EnvironmentSpec.smoke`). The define `STORM_OPEN` is what every sky
but the storm shares its shadow pass by: an open sky's sheet is not torn, banked or closed by
where it is seen from (`openedAt` is 0).

- **A tear may not go through a cloud here** (`coat`'s `bite`). A storm's opens on more
  cloud and is a stroke; against a dark sky it is an eye looking out, so on this map a tear
  reaches out from an edge a little and in from it a third of that. A small one is still
  seen now and then beside an edge.
- **Few strokes lie out over the stars**: the small ones keep to the great ones and fill
  them, or the whole sky is ruled with lines.
- **Everything small is sized in ANGLES and never under a pixel.** Stars painted on a dome
  were texels, soft at any size and dashes overhead, where its columns meet. These are laid
  one to a cell on a cube round the eye and drawn per pixel, so they are points in every
  direction and at every render size. None twinkles: a light moving by itself in a still sky
  reads as a fault.
- **The moon is drawn in the picture's plane** and not as a cap of the sphere, so it is a
  circle at the frame's edge as in its middle. Its seas are the real ones, in their places,
  run together and broken along the shore. They are a grey LIGHTER than the lit air round
  the disc: at that air's own tone they are holes in it.
- **The glow round the moon is kept close to it.** A wide one was tried first, and the
  south-east was a blue day with a moon in it. The light goes into the cloud instead:
  silver along the edges near the moon and where the moon is behind it, dark at its heart.
- **The cloud is thinner in front of the moon** (`parted`), so the thing the sky is lit by is
  seldom hidden for long.
- **The galactic band is mostly the density of the faint stars.** As dust, over a roof, it
  is smoke.
- **There is no disc in the bloom** and nothing in the glow's mask: the halo is in the
  picture, behind the cloud.

The key went from 0.78 to 1.35 with it, for the ground to have a moonlit side: a soldier
stands a median 8.9 (Lab) from what is behind them, where the dome's night gave 6.8. Cost
at 2560x1600 on a desktop card over the painted dome, with the cloud soft: 0.20-0.33 ms, and
0.12-0.23 ms for the phone's. Painting it added 0.04-0.15 and 0.02-0.06, the most of it
facing the moon, and moved the soldiers' contrast not at all.

### The eruption: the explosions' own billows, on a crater

`SkySpec.eruption` is Cinderhaven's: the night above, over a mountain on fire. It has two
halves and one rule, which is that **the volcano and a shell going off in front of it are
drawn by one program, in one set of colours**. The first version was a column of soft ash
painted into the sky. It was good against the sky and wrong in the game, where drawn smoke
stood in front of it, and the player who refused it said why: a volcano joins the ground to
the sky, so nothing can be one thing on the ground and another up there. `volcano-blend.jpeg`
in `reference-media/` is what this one was judged against.

- **The column is real billows at a real place** (`systems/Plume.ts`): instances of an
  icosphere on the crater, drawn by `wgsl/blast.ts` under `PLUME` in the map's `smoke`
  colours. They write depth, so the ridge and the houses hide them and the ink finds their
  edges. From the works, 300 m off, it stands over the player; from the quay it is a
  landmark. Nothing decides anything by it: no ray, no bot and no server has heard of it.
- **Where each billow is, is a function of the sky's clock**, in doubles, so it climbs every
  frame, never steps, and is the same column on every client. One is born small inside the
  crater and is all wisps before it is born again. `slow` is the shader's clock: at an
  explosion's own speed a cloud a hundred metres across boils.
- **A billow is ROUND at this size.** At an explosion's lumps it was mottled granite, eight
  hundred metres off. Its light is one clean terminator, and the column has a lit side of its
  own over that (`b.w`), or it is a heap of lit balls. Its pen line is drawn in the shader.
- **It is modelled by a light of its own** (`column.light`), from the town's side and high,
  not by the key, which comes from behind it. The fire is on the undersides, and only near
  the foot: warm all the way up it is a flame.
- **The head becomes the cloud** by going to `ash` as it climbs, its line with it, while the
  sheet over the crater and down the wind (`eruption.canopy`) is closed in that same `ash`
  and lit from under. Without the ceiling the head was a pale lump with stars behind it.
- **The light is at a PLACE.** Which way the crater lies is taken off the camera every frame
  (`Sky.standStorm`), and the haze is warm toward it (`CelMaterialFactory.hazeFrom`; in a
  reflection bake, from where the probe is), not
  toward the key. There are no beams and no cloud shadow under it: it is lit from below.
- **It costs pixels and not corners**, so what is saved is pixels: the billows go down
  nearest first; only those with fire on them (`Plume.burning`, ahead of the rest) are drawn
  into the glow's mask; and the noise that breaks one into wisps is asked only of one that is
  breaking, which is why its edge is not bitten before that, as an explosion's is.

Cost at 2560x1600 on a desktop card over the dome and the ring it replaced: 0.9 ms facing the
mountain, about half of it the column's, and 0.45 ms facing away; the phone's, 0.2-0.4 ms. A
soldier stands a median 10.7 (Lab) from what is behind them, where the old sky gave 11.4: the
difference is past 34 m, in the warm haze.

### The northern lights: rays standing in a band of glowing air

`MoonlitSpec.aurora` is Skarnvik's, hung behind the moonlit night's cloud and compiled in only
there (`STORM_AURORA`, `shaders/wgsl/aurora.ts`, `CONFIG.sky.aurora`). A band winds along a line
of three sines, its light standing from 90 km up to 300, and a ray of the eye is walked up
through those heights and lit by what it goes through.

- **A band is a VOLUME and never a surface**, by the user's word: the first was a thin sheet met
  exactly, with a crisp coloured hem and folds that lay over one another, and it was cloth hung
  in the sky. So a band is kilometres thick and soft, every ray in it has a foot of its own that
  begins softly, there are gaps between them and stretches with none, and a wide faint glow
  holds them together. **Nothing in it may be an edge that can be followed.**
- **A step takes the thickness's INTEGRAL over it**, not its value at a point, and reads the rays
  blurred by as much of the band's length as it goes through. **Where in the step it reads them is
  one smooth curve** (`placeOf`), and a bend too short for a step to follow is straightened
  (`offAt`'s `stride`); and each pixel sets out from its own place in a step, so what is left is
  grain. Without them a band looked along is a ladder with a rung a
  step; judge a change to it with the contrast turned up, since the rungs are faint and seen in play.
- **The steps are spent only inside the widest bend**, and a line of sight that is never in it skips
  the band, which is most of them. It costs about 0.2 ms with the sky filling the frame on the RTX box. A phone's has not
  been read.
- **Cloud in front of it is kept thin and dark**: a pale green one was taken for the lights.
- **The moon's beams share the sky with it by being FEW** (`CloudLayerSpec.shaft.sparing`). They come
  through the gaps in the cloud, and a sky that is nearly all gap has nothing to cut them: they were one
  grey film over the moon's half of it, which paled the lights and brightened the night. So the layer is
  thicker to the beams than to the eye, by one amount for the far ones and one for those that stand on the
  map; absent is 0. They are silver, or they are taken for rays of the aurora. A change to either
  number is judged at several moments of the drift, since one has many and the next has none, and by the
  frame's mean brightness against the sky before it: this map may not get brighter.
- Its waves and its slide are turned in `Sky`, in doubles, off the sky's one clock, so a match's
  clients see one aurora. It lights nothing: the green on the ground is the map's own sky fill.

### The fair sky: broken cloud over open air, with the sun in it

`SkySpec.fair` is Harrowmead's, a clear summer evening, Coldharbour's, an hour before dusk
over the sea, Kurenai's, a still autumn dusk, Sarab's, late morning over a desert, and the
DEV proving ground's, noon, which is there to be paid for as a shipped map's is. It is
the storm's machine again (the sheet, the strokes, the shadow's pass, the beams, `hazeToward`)
with a surface of its own (`shaders/wgsl/fairSky.ts`) and its own numbers (`CONFIG.sky.fair`),
and nothing in it is an evening's but the map's colours, so it is what another map with the sun
up would ask for.

- **The colours lie round the SUN and not only up the sky**: the horizon's own on the sun's side
  (`low`), another across from it (`across`), cooler as it climbs. On the sun's side it goes up
  by way of the other's rose, because yellow straight into blue is khaki. How far round one is
  looking is taken off the ray as it is, not off its bearing, or it comes to a pinwheel overhead.
- **Warm cloud on cool air is what makes it an evening.** Cloud and air both in the map's amber
  was tried first and was a tan wash with streaks in it. The blue is the one the shade on the
  ground is lit by, and it is kept high; most of what a player sees is the lower half, and gold.
- **A cloud between the eye and the sun is dark with a burning rim, and one across the sky from
  it shows its lit face.** Both in one tone is a grey day.
- **The great strokes' soft edge is narrower than a storm's.** There it goes into more cloud;
  against open air a wide one is a blur among brushwork.
- **The sun is drawn in the picture's plane**, as the moon is, with a white-hot core laid over
  the cloud as well, since a sun does burn through a thin one.
- **The beams are on the sun's side alone.** Across the sky from it one is a stripe with nothing
  to come from.
- **The shafts under the trees are laid over the sky too** (`sky.air`). At the strength the
  painted dome was given they bleached the cloud near the sun, and the sun, to one yellow;
  Harrowmead's intensity went from 1.2 to 0.55, where its wood still fills with gold.
- **Maps in one kind of sky are told apart by what the map is made of.** Harrowmead's is
  gold all the way round because a hay valley is. Coldharbour's keeps a deep blue overhead and
  cream along the horizon, with the cloud slate at its heart: in the other's gold its grey stone
  and red brick are one colour. Its smoke is a warm grey, a cool one being steam. Kurenai's is
  rose, coral and slate blue, so that its maples are the warmest thing in the frame: the cloud
  was tried mauve on a violet air, and the whole sky was one purple. Sarab's is the blue of a
  high sun, because its town is all sand.
- **By day the horizon is white before it is dust.** Blue straight into Sarab's dust was khaki, as
  an evening's yellow into blue is. And there is little cloud (`shape`'s first at -0.55, where an
  evening's is about 0.05): over a white horizon -0.2 was already a grey day.
- **Hills at the fog's end take the haze's `high`.** In the haze's own cream Coldharbour's
  crests were paler than the cloud behind them, which is a cut-out.
- **The opening moment may be the map's** (`CloudLayerSpec.opening`): which way the strokes run
  and how much cloud there is are its own, so one that is good over one town is not over another.
- **The strokes run down neither spawn's view** (100 on Harrowmead, 80 on Coldharbour, 85 on
  Kurenai, 160 on Sarab, where at 135 the view of the mosque was a fan), and over a bay they are
  laid across it. Along them the sky is a fan, on Coldharbour more than anywhere.
- **A gap in a stroke may be round enough to be an eye**, and the bluer the air behind it the more
  it is one. It is why Kurenai and Sarab state an opening moment; one may still go by later.

Cost at 2560x1600 on a desktop card over the dome and the ring it replaced: 0.3-0.55 ms where the
sky fills the frame, and the phone's 0.2-0.25; over the village it is under what the view itself
varies by. A soldier stands a median 10.7 (Lab) from what is behind them, where the old sky gave
11.2, and the same as before inside 34 m. On Coldharbour it is 0.3-0.4 ms, the phone's under 0.25,
and the soldiers' 8.8 did not move. On Kurenai it is 0.3 ms, the phone's under 0.25, and they stand
7.6 from it where the old sky gave 7.5. On Sarab it is 0.26-0.38 ms, the phone's 0.11-0.23, and
they stand 18.3 where it was 17.8.

## The capture zone: laid out in the world, not drawn over it

`CaptureZoneSystem` is the point's boundary and its flag. The rules are about
DRAWING; the meter they annotate is `ConquestSystem`'s and is in
[`CLAUDE.md`](../CLAUDE.md).

- **The ring is the boundary.** It is built at `ControlPointDef.radius`, which is
  what `pointAt` tests, so the line on the floor is not an approximation of the zone —
  it is the zone. Drawing it anywhere else is worse than drawing nothing.
- **It is a thing somebody LAID, not a light nobody could have.** It replaced an
  emissive band with a translucent skirt over it, both in the owner's colour and
  pulsing while contested — a game element painted over the world. Now it is
  whitewashed stones on open ground and a painted line on MADE ground (a
  carriageway, a deck, a plinth, a slab), both in the cel material, so they are lit,
  shadowed, fogged and inked like the wall beside them and owe no fade of their own.
  The stones are seeded per zone and merged one surface per tone, so a ring is at most
  three draws. **Nothing on the ground says who holds the point**: the flag and the
  HUD strip already say it, and colour on the floor was the part that read as UI.
- **It follows the surface you STAND on, not the terrain.** A 28 m ring placed by one
  height sample at the flag is buried at one end (the problem `terrainSlab` solves for
  roads), and sampling `TerrainField` alone is still wrong, because most flags sit on
  something built. The ring takes the highest obstacle-box top up to a step over the
  flag's own `y` (or the floor, where a hillside rises past it) — **but only when it
  is BROAD**, the same top carrying on 0.6 m every way, so a crate or a wall top is
  never mistaken for the floor — else the drawn terrain plus any road sheet on it.
  **Not the nav graph**: it resolved Hollowmere's churchyard ring, flag and all, to
  the ground under the 2 m plinth, which is where the old ring had been drawn.
- **It breaks where it meets a wall.** A stone or a stretch of paint that would
  stand inside a box (`ObstacleField.wallAt` over the band a stone occupies) is not
  laid, so a boundary crossing a building stops at its walls as a real one would.
- **Markers are dressing.** No collider, no `WorldBox`, no mesh, in no bake and in no
  caster list (the world's is fixed before a round's markers exist, and a stone's
  shadow is centimetres); a body walks over a boundary stone. The paint takes
  `ROAD_DEPTH_UNITS` for a road's reason, in its RECIPE, and is inkless by intent only.
- **Every surface of it is OUR renderer's, and no mesh is made of any**
  (`render/ZoneDraw.ts`, `BABYLON_EXIT.md` X4.6b): each ring's stones and paint, each
  pole, and a field and a band on each of a flag's two sheets. **One draw for one**, on
  the recipes `get` and `getCloth` keep (`CelMaterialFactory.celRecipe`), so the depth
  bias stays what `get(hex, depthUnits)` keys its cache on: pipeline state, -8 on the
  paint and nothing elsewhere, the cloth `CEL_SMOOTH`. **The one order is drawn at TWO
  points until X4.6d, and in the one run since** ("The one run"), because these
  surfaces were ON that list, every test is LEQUAL, and **a tie here is not a
  curiosity**: under a 0.05 m near plane a 32-bit float depth steps every
  half-millimetre at 18 m and every 3 mm at 53 m, so a blade growing through a stone
  ties along their intersection for real. **While the water was Babylon's, no one point
  held** (all at `"beforeAlphaTest"`, 8 pixels of `ring-stones` and 7 of `ring-flown-far` by up
  to 68/255; all at `"first"`, 54 of `ring-behind-field` by up to 113/255), so a near and a far
  run stood either side of Babylon's list. With the water in the run, the one key each has
  against the blades and the water is the merge's. No stone, paint or pole triangle meets a
  `backed` pane's box, which is all that is left on that list. **What holds this, and what does not**:
  `kit:hash --models` cannot fail on `ZoneDraw`'s draw, because its stand-in rebuilds
  a mesh from what the builders hand over, so what it covers is the geometry, the
  order, the names and the recipes handed over, and since the review the SPHERE
  (`addSurface` itself is run and its sphere compared with the mesh's, bit for bit, a
  throw on any difference). The rebasing onto the round's arrays, the upload's default
  colour and `uv`, the cloth's `rewrite`, and the merge are outside it and only the
  bank's byte comparison holds them (`ring`, `ring-stones`, `ring-flown`,
  `ring-flown-far`, `ring-behind-field`; `plans/webgpu-ref/exact.mjs`). **Among
  themselves they keep Babylon's order** (`Game.nearestPull`, inside the render): nearest
  first by the sphere's centre off `globalPosition`, the order of building breaking a
  tie, which a sheet's field and band always are. Each surface's sphere is the one its
  mesh held (off its vertices' box, or a sheet's stated reach whatever shape it takes),
  and the size gate (`keepsSphere`, per surface, from `Game.drawZones`) and the frustum
  (the sphere alone, `inPlanes`) read it as they read the mesh's. **`FlagCloth.inView`
  reads the same sphere against the LAST render's planes**, which is what decides
  whether a flag steps, so it is a question about the picture as well as the cost.
  **The cloth is a vertex buffer of ours rewritten as the sheet moves, and allocates
  nothing**: a sheet's vertices are one range of the round's one set of arrays, a field
  and a band two ranges of indices over them, `Sheet.present` two `writeBuffer`s where
  it was four uploads and an array. **What a surface does not carry reads what Babylon's
  empty buffer read**: (0, 0, 0, 1) for `color`, (0, 0) for `uv`; the pole keeps its
  real `uv`. Fog, light, shadow receipt and the ink are the cel fragment's and the
  frame's, so all of them come for free; it is in no glow mask (nothing here is
  emissive), no shadow map, no lamp atlas and no bake, and it never was. Every map is a
  round's since X5.3c (the map editor's build had no zones), and `Game.teardownMap` takes
  the draw and the geometry back.
- **The flag IS the meter, and it is cloth rather than a picture of cloth.**
  `FlagCloth` replaced a translucent 20 m beacon: a pole with a flag flown at
  `|meter|` of its height in the colours of the side the meter leans to (`teamLook`'s
  worn colour, a darker hoist band), so a neutralisation is the flag coming down in
  the owner's colours and going back up in the attacker's, and a point nobody has
  touched flies plain canvas at the foot. The sheet is a Verlet grid (16 x 10) with
  stretch, shear and soft bend constraints, its hoist pinned to the pole, pushed
  **per triangle** by the part of the air it faces — `CONFIG.wind.flag`, in SI units,
  on `CONFIG.wind.dir`'s bearing with a gust on the foliage's own wavelength and a
  cross-flow that travels from hoist to fly. A vertex wave is what it must not become:
  every ripple the same height and nothing that droops or snaps is card, not cloth.
  It steps at a fixed 120 Hz, only past neither the fog wall nor the edge of the view,
  and casts no shadow because it moves every frame. **Its cost is the constraint
  loop**: at 16 x 10 and seven passes, five flags in view from Harrowmead's corner
  spawn were 0.36 ms of the frame — more than the rest of `gameplay` — so it runs four
  passes, and a flag past 44 m (back under 40) is simulated on an 11 x 7 sheet that
  the running one is RESAMPLED into, velocity and all, so the handover does not
  re-settle. The profiler files all of it under `zones`, and `pools.zones` (report
  version 31) counts the draws, which left `counters.drawCalls`.
- **Cloth is shaded SMOOTH** (`getCloth`, `CEL_SMOOTH`): the cel
  shader's facet normal on a grid that fine is a lattice of flickering diamonds, so a
  bending sheet takes the interpolated normal and the bands still cut hard along its
  folds. The player's hands, a soldier's figure and a floor of DRIFT ("Snow") share it, and
  nothing else may — a coarse primitive's facets are the look.
- **A pole never goes through a ceiling.** Many points are INDOORS (Hollowmere's
  chapel, barn and dock shed, a Greyfen house, three of Coldharbour's office floors),
  so `mount` casts up from the ring's own surface once at build and, if the 10 m pole
  is not clear, flies the flag from the ROOF over the point on a 6 m pole instead —
  found by one `castBody` down from above. A layout that moves a point under a roof
  owes nothing; one that stands it beside a tall wall should expect the fly to cross
  it, because the cloth collides with nothing.

The through-line is that every one of these is a case where the honest thing to
draw is not the cheap thing to draw, and the cheap version fails in a way that
reads as a *rules* bug rather than a drawing one: a ring that is not the zone
makes a capture look broken, a ring buried in a slope makes it look absent, a
skirt at a readable alpha makes the screen white, a marker that does not fade
makes a flag at 200 m look like a flag at 20, and a pole through a chapel roof
makes the whole village look like a set.
