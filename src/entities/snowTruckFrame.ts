/**
 * snowTruckFrame.ts — Where the SNOW TRUCK's joints are, as numbers: the truck's
 * (`truckFrame.ts`), whose body and gun it has, but for how far its ground contacts reach.
 * Owns: `SNOW_TRUCK_FRAME` and `UNIT_REACH`.
 * Invariants: the simulation reads this through `entities/vehicleKinds.ts` and
 * `SnowTruckModel.ts` places its joints from it, so neither can drift from the other.
 * Never: imports a model file, or anything that draws.
 */
import type { HullFrame } from "./hullFrame";
import { AXLE_Z, TRUCK_FRAME } from "./truckFrame";

/** How far fore and aft of its axle a track unit's end wheels stand. */
export const UNIT_REACH = 0.52;

/**
 * The contacts reach to the END WHEELS of the units, which is where a belt meets what it
 * climbs. The springs' stations stay the axles: each unit rocks on one.
 */
export const SNOW_TRUCK_FRAME: HullFrame = { ...TRUCK_FRAME, contactReach: AXLE_Z + UNIT_REACH };
