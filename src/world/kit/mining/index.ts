/**
 * kit/mining/index.ts — The mining-town set: what an arctic mine leaves on its
 * mountainside. One file per builder, and this barrel. Part of the kit:
 * follows the contract in kit/core.ts.
 * Invariants: a building here that climbs a hill does it in TIERS that lie
 * beside one another in plan, never stacked, because a flag's ring has no
 * height (`ConquestSystem.pointAt`) and a floor over another floor would hold
 * the flag from out of sight.
 */
export { buildBarrack } from "./barrack";
export { buildChurchBell } from "./churchBell";
export { buildIcebreaker } from "./icebreaker";
export { buildSledge, buildSnowcat } from "./snowcat";
export { buildFuelTanks } from "./fuelTanks";
export { buildIceRidge } from "./iceRidge";
export { buildMineHead } from "./mineHead";
export { buildTramway } from "./tramway";
export { buildWindingHouse } from "./windingHouse";
export { buildMineChurch } from "./mineChurch";
export { buildMinerHouse } from "./minerHouse";
export { buildOreMill } from "./oreMill";
export { buildQuayShed } from "./quayShed";
export { buildTerraceWall } from "./terraceWall";
export { buildWharf } from "./wharf";
