/**
 * truckFrame.ts — Where the TRUCK's joints are, as numbers: the wheels' three
 * extents the drive reads (`gauge`, `contactReach`, `wheelReach`) and the
 * offsets of every joint between the collider box and the roof station's gun
 * and sight, as `TRUCK_FRAME`, plus the drawing constants those are derived
 * from.
 * Owns: those numbers and nothing else — no node, no mesh, no behaviour.
 * Invariants: **no `@babylonjs/core`** — `Vehicle` reads `TRUCK_FRAME` through
 * `entities/vehicleKinds.ts`, and `TruckModel.ts` IMPORTS every constant here
 * and places its nodes FROM them, so the simulation's replay
 * (`entities/hullFrame.ts`) and the drawn station cannot drift apart. A number
 * here is a DRAWING decision the physics also needs; one only the drawing
 * needs stays in the model's own files.
 * Never: imports a model file, or anything that draws.
 */
import type { HullFrame } from "./hullFrame";

/**
 * Half the track — how far out from the centreline the wheels stand.
 *
 * The real vehicle's 2.14 m at 0.98 of life. The tyres end 1.22 m out under arches
 * that end at 1.25, and the cab between them is 0.95: it is the arches that stand out
 * of this body, and not the wheels.
 */
export const TRACK_X = 1.05;
/** How far fore and aft the axles stand: half the real one's 3.30 m wheelbase, at the same scale. */
export const AXLE_Z = 1.62;
/**
 * The gauge `Vehicle` splits one hull speed into two side speeds with. The
 * WHEEL track, because that is where the ground contacts are.
 */
export const TRACK_GAUGE = TRACK_X * 2;
/**
 * How far fore and aft of the centre the ground contacts reach.
 *
 * The AXLES and not the bumpers: a truck touches the ground at its tyres, and
 * a contact sampled out at the tailgate is a vehicle rearing up on a kerb its
 * wheels have not reached. This is what `TRACK_REACH` is to a tank, and it is
 * shorter relative to the body for the same reason the overhangs exist.
 */
export const CONTACT_REACH = AXLE_Z;

/** The top of the cab roof. Everything above this is the weapon station. */
export const ROOF_Y = 2.25;

/** Where the station stands: the middle of the cab, where the hatch is it closes. */
export const RING_Z = -0.35;
/** The deck that turns, and the trunnion over it. */
export const DECK_Y = ROOF_Y + 0.1;
/**
 * How high the gun is hung, over the roof. A gun is hung this high by its own LENGTH:
 * at `mg.pitchMax` the back of the receiver swings down and in, and passes the bolts of
 * the hatch under it by 3 cm.
 */
export const TRUNNION = 0.48;
/** Trunnion to muzzle, and a flash's width past it. */
export const MG_REACH = 1.12;

/**
 * This kind's joints as numbers (`entities/hullFrame.ts`), which `buildTruck`
 * places its nodes FROM, so the simulation's replay and the drawn station
 * cannot drift. The ring is INERT and at the sprung body's origin, and there
 * is no main gun. The suspension's travel is bounded at the wheel STATIONS,
 * which on this vehicle are the axles — the same place the ground contacts
 * are, because a truck's wheels are its suspension and its contact patch at
 * once. On a tank the two differ, which is the whole reason the frame states
 * both.
 */
export const TRUCK_FRAME: HullFrame = {
  gauge: TRACK_GAUGE,
  contactReach: CONTACT_REACH,
  wheelReach: AXLE_Z,
  turretAt: [0, 0, 0],
  gun: null,
  mgMountAt: [0, DECK_Y, RING_Z],
  mgGunAt: [0, ROOF_Y + TRUNNION - DECK_Y, 0],
  mgMuzzleAt: [0, 0, MG_REACH],
  // In front of the sensors' glass, and ahead of the two plates either side of them.
  mgSightAt: [-0.36, 0.07, 0.52],
};
