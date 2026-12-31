/**
 * BuildingKit.ts — Facade for the parametric structure builders. Re-exports
 * the shared types and the BUILDERS registry; the implementation lives in
 * kit/ (core.ts = Build accumulator + palette + contract, buildings/,
 * city/, desert/, harbour/, japan/, mining/, structures/,
 * terrain.ts).
 * Invariants: builders assemble AT THE ORIGIN, UNROTATED and NEVER make a
 * collider — they declare `BoxSpec`s, and MapBuilder owns the visual/collider
 * split (`collider()`). A builder may take a BuildCtx to read the world it is
 * about to land in (the road bends onto the ground), but still returns
 * origin-local geometry. Collider top faces must stay within
 * CONFIG.nav.stepHeight of adjacent ground; ramp colliders need rotX.
 * New builders: write them in the kit/ file (or set directory) they belong
 * to, register here.
 * No Hollowmere special-casing.
 */
export type {
  BoxSpec,
  BuildCtx,
  BuildParams,
  LocalLight,
  PaneSpec,
  Structure,
} from "./kit/core";

import {
  buildCottage,
  buildTownhouse,
  buildTavern,
  buildSmithy,
  buildRuin,
  buildWatchtower,
  buildChapel,
  buildBarn,
  buildMill,
  buildBoathouse,
  buildGatehouse,
  buildStiltHut,
  buildJungleRuin,
  buildJungleManor,
} from "./kit/buildings";
import {
  buildBarrier,
  buildCar,
  buildDepot,
  buildMonument,
  buildOffice,
  buildParkade,
  buildPlanter,
  buildQuay,
  buildShophouse,
  buildStreetLight,
  buildTower,
} from "./kit/city";
import {
  buildAdobeHouse,
  buildBlastWall,
  buildCaravanserai,
  buildCompoundWall,
  buildFuelStation,
  buildGranary,
  buildGraves,
  buildHammam,
  buildMinaret,
  buildMosque,
  buildPylon,
  buildQubba,
  buildSandbags,
  buildShellBlock,
  buildSouk,
  buildTent,
  buildTownGate,
  buildWindTower,
} from "./kit/desert";
import {
  buildCareenedHull,
  buildFishRack,
  buildHarbourCrane,
  buildLighthouse,
  buildNetLoft,
  buildSaltPan,
  buildSmelter,
} from "./kit/harbour";
import {
  buildArchBridge,
  buildBellTower,
  buildGardenWall,
  buildKura,
  buildMachiya,
  buildMinka,
  buildPagoda,
  buildStonePagoda,
  buildTeahouse,
  buildTempleGate,
  buildTempleHall,
  buildToro,
  buildTorii,
} from "./kit/japan";
import { buildBarrack, buildChurchBell, buildIcebreaker, buildMineChurch, buildMinerHouse, buildOreMill, buildFuelTanks, buildIceRidge, buildMineHead, buildQuayShed, buildWharf, buildSledge, buildSnowcat, buildTramway, buildWindingHouse, buildTerraceWall } from "./kit/mining";
import {
  buildSilo,
  buildWell,
  buildStall,
  buildFence,
  buildStoneWall,
  buildBridge,
  buildTrestleBridge,
  buildTempleRuin,
  buildHaystack,
  buildLampPost,
  buildCart,
  buildCrates,
  buildWoodpile,
  buildShed,
  buildTrough,
  buildShrine,
  buildKiln,
} from "./kit/structures";
import {
  buildTerrace,
  buildRamp,
  buildRoad,
  buildJetty,
  buildBoardwalk,
  buildStairs,
} from "./kit/terrain";

/** Every builder, keyed by the name the layout data uses. */
export const BUILDERS = {
  cottage: buildCottage,
  townhouse: buildTownhouse,
  tavern: buildTavern,
  smithy: buildSmithy,
  ruin: buildRuin,
  watchtower: buildWatchtower,
  chapel: buildChapel,
  barn: buildBarn,
  silo: buildSilo,
  mill: buildMill,
  boathouse: buildBoathouse,
  gatehouse: buildGatehouse,
  manor: buildJungleManor,
  stiltHut: buildStiltHut,
  jungleRuin: buildJungleRuin,
  well: buildWell,
  stall: buildStall,
  fence: buildFence,
  stoneWall: buildStoneWall,
  bridge: buildBridge,
  trestleBridge: buildTrestleBridge,
  templeRuin: buildTempleRuin,
  terrace: buildTerrace,
  ramp: buildRamp,
  road: buildRoad,
  jetty: buildJetty,
  boardwalk: buildBoardwalk,
  stairs: buildStairs,
  haystack: buildHaystack,
  lamp: buildLampPost,
  cart: buildCart,
  crates: buildCrates,
  woodpile: buildWoodpile,
  shed: buildShed,
  trough: buildTrough,
  shrine: buildShrine,
  kiln: buildKiln,
  // The downtown set — see kit/city/index.ts, whose header owns the four
  // rules a building that stacks walked floors has to obey.
  tower: buildTower,
  office: buildOffice,
  shophouse: buildShophouse,
  depot: buildDepot,
  parkade: buildParkade,
  planter: buildPlanter,
  barrier: buildBarrier,
  quay: buildQuay,
  car: buildCar,
  streetLight: buildStreetLight,
  monument: buildMonument,
  // The desert-town set — see kit/desert/, whose header owns the stair lane
  // every building in it that is climbed is built around.
  adobeHouse: buildAdobeHouse,
  compoundWall: buildCompoundWall,
  shellBlock: buildShellBlock,
  mosque: buildMosque,
  minaret: buildMinaret,
  souk: buildSouk,
  windTower: buildWindTower,
  caravanserai: buildCaravanserai,
  hammam: buildHammam,
  granary: buildGranary,
  blastWall: buildBlastWall,
  sandbags: buildSandbags,
  pylon: buildPylon,
  qubba: buildQubba,
  graves: buildGraves,
  fuelStation: buildFuelStation,
  tent: buildTent,
  townGate: buildTownGate,
  // The volcanic-coast set — see kit/harbour/, whose header owns the rule
  // that everything walked in it (the smelter's deck and its flight) obeys
  // kit/terrain.ts, and the argument for why nothing else in it is climbed.
  smelter: buildSmelter,
  lighthouse: buildLighthouse,
  crane: buildHarbourCrane,
  fishRack: buildFishRack,
  careenedHull: buildCareenedHull,
  netLoft: buildNetLoft,
  saltPan: buildSaltPan,
  // The temple town — see kit/japan/index.ts, whose header owns the curved roof and
  // the rule that vermilion is spent on the sacred and the crossed alone.
  pagoda: buildPagoda,
  templeHall: buildTempleHall,
  templeGate: buildTempleGate,
  bellTower: buildBellTower,
  machiya: buildMachiya,
  minka: buildMinka,
  teahouse: buildTeahouse,
  kura: buildKura,
  torii: buildTorii,
  toro: buildToro,
  stonePagoda: buildStonePagoda,
  gardenWall: buildGardenWall,
  archBridge: buildArchBridge,
  // The mining town — see kit/mining/index.ts, whose header owns why a building
  // that climbs a hill does it in tiers.
  oreMill: buildOreMill,
  minerHouse: buildMinerHouse,
  barrack: buildBarrack,
  mineChurch: buildMineChurch,
  churchBell: buildChurchBell,
  icebreaker: buildIcebreaker,
  snowcat: buildSnowcat,
  sledge: buildSledge,
  iceRidge: buildIceRidge,
  wharf: buildWharf,
  quayShed: buildQuayShed,
  fuelTanks: buildFuelTanks,
  mineHead: buildMineHead,
  windingHouse: buildWindingHouse,
  tramway: buildTramway,
  terraceWall: buildTerraceWall,
} as const;

export type BuilderKind = keyof typeof BUILDERS;

/**
 * Kinds whose geometry is a function of the ground under them, so moving one
 * is a rebuild rather than a translate. (The map editor's drag path patched
 * meshes in place, which was correct for everything else and stale for these;
 * a build reads the list still.)
 *
 * **Declaring a `BuildCtx` parameter on a builder is what puts it here**: a
 * builder that reads the ground and is missing from this set is drawn against
 * the floor it was dragged away from until the next full rebuild. The road is
 * contoured, the three runs step (`groundRun`), and the pylon's span is drawn
 * to the ground under the next pole. The townhouse and the cottage read no
 * ground at all and are here for the same reason: their doors, their studding
 * and the rest of their dressing are seeded off where they stand
 * (`streetSeed`). The chapel lays its floor a step over the highest ground
 * under its nave and carries its footings down to the lowest. The stilt hut
 * cuts each pile to the ground under it, and seeds its dressing as the
 * cottage does. The cart sits down on the ground under its four wheels, and
 * seeds its load, its paint and its lock off where it stands. The crate
 * stack seeds the barrel stood against it off where it stands, and stands
 * that barrel on the ground under it. The jungle
 * ruin cuts its plinth, its steps, its veranda and its rubble to the ground
 * under them, and seeds its decay off where it stands. The temple carries its
 * lowest terrace's facing, its south stair and its causeway down to the
 * ground, and seeds its decay the same way. The market stall seeds its trade,
 * its front and its canvas off where it stands, and cuts its posts and boarding
 * to the ground under them. The shed seeds its cladding, its roof, its door and
 * what hangs on it off where it stands, and carries its footing down to the
 * ground under each wall. The burnt cottage (`ruin`) seeds its stonework, its
 * breaks and its debris off where it stands, and carries the first course of
 * every face, its footings, its heaps and its threshold down to the ground. The woodpile seeds how it is ended, how it is
 * covered and every billet off where it stands, and carries its posts and the
 * stones under its bearers down to the ground. The watchtower cuts its legs,
 * its pads and its ramp's bents to the ground under each, and seeds its board
 * ends, its joints and the billets by its fire off where it stands. The well
 * carries the flags round its foot down to the ground under each, and seeds
 * its stonework, which half its lid covers and which side its crank is on.
 * The footbridge seeds its planks, its boarding and its stones off where it
 * stands, stands its bank seats where the bank falls away under it and cuts
 * each pile into the bed. The jetty seeds its planks, its piles' heads and
 * what lies at its head off where it stands, finds its head as the end the
 * ground falls away under, and cuts each pile, brace, sill and step to the
 * ground under it.
 * The kiln seeds which of its fire mouths are firing, where its bonts are
 * tightened, its weathered brickwork and what lies at its foot off where it
 * stands, and carries its plinth down to the lowest ground round the drum.
 * The kura seeds its crest, which of its doors and shutters are open, which
 * windows it has and where its plaster has spalled off where it stands, and
 * carries its granite plinth and its door step down to the ground. The machiya
 * seeds its lattice, what stands before each bay, its signboard, its Shōki,
 * its loft window, its smoke vent, its back door and the mark on its noren
 * off where it stands, and carries its plinth, its step and its bamboo fence
 * down to the ground. The minka seeds which end is stacked with firewood,
 * whether persimmons are drying over it, whether its smoke gables are open or
 * plastered with the fire charm, its back door's bay and its door's wicket off
 * where it stands, and carries its plinth, the stones under its engawa and its
 * two steps down to the ground. The pagoda seeds the lengths of its podium's
 * stones and its flags off where it stands, and carries its podium and the
 * flight on each face down to the ground. The teahouse seeds which end has
 * the round window, its gable's finish, its tokonoma's bay, its lanterns, its
 * blinds, its wind bell, the sandals on its step and the mark on its noren off
 * where it stands, and carries its footings, its underfloor, its step and its
 * stepping stones down to the ground. The temple hall seeds the lengths of its
 * stones and boards, the characters on its plaque and whether lanterns hang at
 * its back off where it stands, and carries its granite base and its steps
 * down to the ground. The temple gate seeds the lengths of its kerb stones
 * and flags, the first two characters on its plaque and the pilgrims' slips
 * on its posts off where it stands, and carries its platform and its
 * two steps down to the ground. The torii seeds the characters on its plaque
 * or its posts and the twist of its rope off where it stands, and carries each
 * post's plinth down to the ground under it. The garden wall seeds the lengths
 * of its kerb stones off where it stands, and carries each stone down to the
 * ground under it. The stone lantern seeds the characters on its shaft, which
 * of its deer is the stag and where lichen grows on its cap off where it
 * stands, and carries its foundation stone down to the ground. The stone
 * pagoda seeds the lengths of its kerb stones, the lichen on its roofs and
 * the maple leaves lying on it off where it stands, and carries its kerb down
 * to the ground. The bell tower seeds the lengths of its platform's stones,
 * flags and steps, the leaves blown onto it and the characters on its board
 * of the hours, and carries its platform's face and its steps down to the
 * ground. The arched bridge seeds its planks, its stones and the leaves blown
 * onto it off where it stands, and carries its abutments, its footings
 * and its wing stones down to the ground. The boardwalk seeds its boards,
 * its stringers' splices, its piles and its creeper off where it stands, and
 * cuts each pile, footing and brace to the ground under it. The stair seeds
 * its treads, its posts and its creeper off where it stands, and carries its
 * strings' feet, its trestle posts and their footings down to the ground.
 * The net loft seeds its paint, which dark windows are shuttered, its slate
 * runs and what lies in its undercroft off where it stands, and carries each
 * pier's footing down to the ground under it. The planter seeds its planting,
 * its ivy and the corner knocked off its coping off where it stands,
 * and carries its toe down to the lowest ground under its corners. The quay
 * crane seeds its door's paint, its shutters, its slate runs, its stones and
 * what lies on its quay off where it stands, and carries its quay block's
 * footing down to the lowest ground round it. The careened hull seeds whether
 * her topsides are tarred or oiled, where her tarpaulin begins, her oars, her
 * port letters and what lies on the hard beside her off where she stands, and
 * carries her cribbing's footings, her shores' soles and that clutter down to
 * the ground under each. A row of graves seeds each grave's kerb, mound and
 * steles off where it stands, stands every grave on the ground under it and
 * steps its one low collider with the ground (`groundRun`). The black tent
 * seeds its sag, its rolled end, its curtain and what is inside it off where
 * it stands, and carries every pole, stake and wall foot down to the ground.
 * The caravanserai seeds its scars, its postern, its crater, its paving and
 * its pocks off where it stands, and carries its plinth's face and the ramp
 * at its gate down to the ground. The shelled block seeds its render, its
 * shops and their signs, what is left in every window and every room, its
 * scars and its roof off where it stands, and carries its plinth's face down
 * to the ground. The saint's tomb seeds which side its lamp niche is on, the
 * rags on its grilles, its spalls, its pocks, its spouts and its roof's
 * patches off where it stands, and carries its plinth's face and the
 * half-step at its door down to the ground. The fuel station seeds its
 * soffit's gaps and fittings, its fascia, its panes, its dials, its drifts,
 * stains and scars off where it stands, and carries its forecourt's edge,
 * its tank's feet and its sign's plinth down to the ground. The granary
 * seeds where each bin's lifts break, which way its hatch faces and whether
 * it is shut, what stops its filling hole, its stains, pocks and gouge, the
 * hands and the tally on it and what lies on its platform off where it
 * stands, and carries its platform's face down to the ground. The silo
 * seeds which diagonal carries its chute and which side its blower pipe
 * rises, its lug columns, its spalled staves, its damp and rust, a shell's
 * bite and what fell, its vent and its spare staves off where it stands, and
 * carries its footing and the apron at its chute's foot down to the ground.
 * The parked car seeds whether its front wheels were left turned, which
 * wheels have lost their hubcaps, its roof rack, its aerial, its second
 * mirror and a sun visor left down off where it stands; it stands on a
 * street and carries nothing to the ground. The town gate seeds which pier
 * the shell found, its lamps' glass, its pocks, its sign's wound, the
 * inscriptions and what each barricade has gathered off where it stands,
 * and carries its piers' plinths and every barricade's bottom course down
 * to the ground. The trough seeds which end its valve chamber is at, where
 * its rim is worn, a mended crack, its overflow, what floats in it and what
 * is left at its rail off where it stands, and carries its plinth, its
 * posts and a bucket down to the ground. The barrier seeds each unit's
 * offset, its paint, its loops and every scuff, strike and spall off where
 * it stands, and beds a unit standing over a dip on a pad carried down to
 * the ground. The courtyard house seeds its door, its windows' joinery, its
 * scars and pocks, what stands on its roofline and which way its dish looks
 * off where it stands, and carries its plinth's face down to the ground. The
 * miner's house seeds its paint, the side its porch is on, which windows are
 * lit, its snow and what is stood against it off where it stands, and carries
 * its foot, its porch's and its drifts down to the ground. The barrack seeds
 * its sashes, its ice and its snow, and carries its foot and its drifts down.
 * The mine's church seeds its lit panes and its ice and the bell tower its ice,
 * and both carry their foot and their drifts down. A sledge seeds its load, and
 * neither it nor a snowcat asks the ground anything. A tramway cuts its trestles
 * to the ground under each. An ice ridge seeds its slabs. A wharf's
 * piles go down to the ground under each.
 */
export const CONFORMS_TO_TERRAIN: ReadonlySet<BuilderKind> = new Set([
  "road",
  "stoneWall",
  "fence",
  "compoundWall",
  "pylon",
  "townhouse",
  "cottage",
  "chapel",
  "stiltHut",
  "jungleRuin",
  "templeRuin",
  "cart",
  "crates",
  "stall",
  "shed",
  "ruin",
  "woodpile",
  "watchtower",
  "well",
  "bridge",
  "jetty",
  "boardwalk",
  "stairs",
  "kiln",
  "kura",
  "machiya",
  "minka",
  "pagoda",
  "teahouse",
  "templeHall",
  "templeGate",
  "torii",
  "gardenWall",
  "toro",
  "stonePagoda",
  "bellTower",
  "archBridge",
  "netLoft",
  "planter",
  "crane",
  "careenedHull",
  "graves",
  "minerHouse",
  "barrack",
  "mineChurch",
  "churchBell",
  "snowcat",
  "sledge",
  "iceRidge",
  "wharf",
  "tramway",
  "tent",
  "caravanserai",
  "shellBlock",
  "qubba",
  "fuelStation",
  "granary",
  "silo",
  "car",
  "townGate",
  "trough",
  "barrier",
  "adobeHouse",
] as const);
