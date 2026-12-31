/**
 * props/index.ts — Scatter prop factories (trees, gravestones, lanterns,
 * fungus, logs, fire drums, rubble, boulders, brambles, barrels, jungle
 * trees). Pure geometry builders: each assembles PARTS (`world/parts.ts`) at
 * the origin and returns the root of a parented hierarchy; placement, the
 * flatten, merging and colliders are the caller's job. Nothing here touches a
 * scene or a Babylon mesh — every surface is a `GeometryBuffer` built through
 * `src/geometry/`, merged as parts, and recorded by `worldRecords`, no mesh.
 * Invariants: emissive parts (lantern glow, fire, fungus) MUST set
 * metadata.noInk (and noGlow where they shouldn't feed the bloom).
 * Foliage the wind moves calls `marksSway`, and NOTHING a collider stands in
 * for may (`PROP_BODIES` is the list to check) — see `world/sway.ts`.
 * Never make a collider here — colliders come from MapBuilder only
 * (`PROP_BODIES`, recorded by `collider()`).
 * Never call `Math.random()` here — the jitter that makes a stand of trees look
 * like a stand of trees comes from the seeded streams the caller hands in, so
 * the same layout builds the same world on every boot (see world/rng.ts).
 * **What a builder draws from `rng` is stated twice**, in the builder and in
 * its replay (`sharedDraws.ts`): a placement no longer builds its prop — it
 * wears one of its kind's variants (`world/scatterVariants.ts`) — and spends
 * its builder's shared draws by replay, so a builder that changes what it
 * draws from `rng` owes its replay the same change. `npm run kit:hash` fails
 * when the two disagree. A builder's own streams (`sub`, a tree's `own`) move
 * only its variants.
 * One builder here is NOT a scatter prop and may not become one: the liana
 * veil is built by `buildJungleTree` and parented to its trunk, because a
 * curtain has to hang from a crown and scatter placement is what pushed it
 * away from every crown on the map. Its own header carries the measurement.
 *
 * This file is the set's contract and its barrel: `MapBuilder` imports the
 * builders, their replays and `RIM_WOOD` from here. Each prop is a file of its own beside it
 * — `deadTree`, `pine`, `ash`, `jungleTree` (with the liana veil), `palm`,
 * `fern`, `bamboo`, `fireDrum`, `boulder` and `cask` — with the few-dozen-line ones
 * together in `small.ts`, the city's dressing in `junk.ts` and the temple
 * valley's maple and its fallen leaf in `maple.ts`. What more than one of them is built from is
 * `geometry.ts` (the shapes), `crown.ts` (the broadleaf crown the ash and the
 * maple share, and the bamboo borrows from), `frond.ts` (the two palms' feather
 * frond) and `palette.ts` (the shared colours). A prop never imports
 * another prop.
 *
 * Scatter props for Hollowmere — the loose dressing that fills space between
 * the authored buildings. Harvested from the retired room themes; each builder
 * takes `mats` — plus an `rng` where the prop is randomised —
 * assembles a parented hierarchy of parts at the origin, and returns the root.
 * A `.parent =` here says where a part goes in its parent's frame and nothing
 * more: `flattenParts` composes it into the part's own transform at emit time,
 * and keeps Babylon's child order, which is the order the merge concatenates.
 * Emissive children are tagged `noInk` so the outline shell doesn't swallow
 * their glow.
 *
 * Placement (position, rotation, scale) is the caller's business — unlike the
 * old `PropSpec`, these carry no counts and no transform of their own.
 *
 * **`rng` and `sub` have no default, and must not get one back.** They used
 * to default to `Math.random`, so a caller that forgot a seed built a nav
 * graph that differed between page loads; now it fails to compile. MapBuilder
 * passes the map's seeded streams and `kit:hash` passes fixed ones. A `sub`
 * that defaults to `rng` is still seeded, and is fine.
 */
export { RIM_MAPLE, RIM_WOOD } from "./palette";
export { buildDeadTree } from "./deadTree";
export { buildPine } from "./pine";
export { buildAshTree } from "./ash";
export { buildJungleTree } from "./jungleTree";
export { buildFernClump } from "./fern";
export {
  buildButtressLog,
  buildCarvedStele,
  buildGravestone,
  buildFungus,
  buildLog,
  buildBramble,
  buildRubble,
} from "./small";
export { buildFireDrum } from "./fireDrum";
export { buildBoulder } from "./boulder";
export { buildBarrel } from "./cask";
export {
  buildSkip,
  buildBinPair,
  buildPalletStack,
  buildTrafficCone,
  buildLitter,
} from "./junk";
export { buildPalm } from "./palm";
export { buildMaple, buildLeafLitter, mapleCrownOf } from "./maple";
export { buildBamboo } from "./bamboo";
export { SHARED_DRAWS } from "./sharedDraws";
