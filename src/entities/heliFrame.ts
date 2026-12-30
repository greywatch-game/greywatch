/**
 * heliFrame.ts — Where the HELICOPTER's joints are, as numbers: the skids'
 * three extents the drive reads (`gauge`, `contactReach`, `wheelReach`) and the
 * offsets of every joint between the collider box and the chin gun's muzzle and
 * the gunner's sight, as `HELI_FRAME`, plus the drawing constants those are
 * derived from.
 * Owns: those numbers and nothing else — no node, no mesh, no behaviour.
 * Invariants: **no `@babylonjs/core`** — `Vehicle` reads `HELI_FRAME` through
 * `entities/vehicleKinds.ts`, and `HeliModel.ts` IMPORTS every constant here
 * and places its nodes FROM them, so the simulation's replay
 * (`entities/hullFrame.ts`) and the drawn chin gun cannot drift apart. A
 * number here is a DRAWING decision the physics also needs; one only the
 * drawing needs stays in the model file.
 * Never: imports a model file, or anything that draws.
 */
import type { HullFrame } from "./hullFrame";

/** How far out the two skid runners stand. The gauge, and the roll stance. */
export const SKID_X = 0.84;
/**
 * Half the length of ground the hull stands on, about its own MIDDLE, which is the
 * point the drive puts on the floor. The runners are the same ground and not the same
 * place: they are under the mast, which is ahead of the middle (`heliHull.ts`).
 */
export const STANCE = 1.9;

/** The gauge `Vehicle` splits one hull speed into two side speeds with. */
export const SKID_TRACK = SKID_X * 2;

/**
 * The chin turret's trunnion, and how far the muzzle reaches from it, which is
 * the RADIUS of the circle the barrels sweep under the nose. Three things hold them
 * where they are (`HeliModel.ts`' clearances): the pad under a gun laid as far down as
 * it goes, the belly behind it, and the sensor ball over it.
 */
export const MG_Y = 0.6;
export const MG_Z = 4.5;
export const MG_REACH = 0.7;

/**
 * This kind's joints as numbers (`entities/hullFrame.ts`), which `buildHeli`
 * places its nodes FROM, so the simulation's replay and the drawn chin gun
 * cannot drift. The ring is INERT and at the sprung body's origin, the gun
 * hangs at its mount's own origin, and there is no main gun. The skids ARE
 * the suspension and the contact patch at once, exactly as a truck's axles
 * are, so the two reaches are the same number here.
 */
export const HELI_FRAME: HullFrame = {
  gauge: SKID_TRACK,
  contactReach: STANCE,
  wheelReach: STANCE,
  turretAt: [0, 0, 0],
  gun: null,
  mgMountAt: [0, MG_Y, MG_Z],
  mgGunAt: [0, 0, 0],
  mgMuzzleAt: [0, 0, MG_REACH],
  // The gunner's eye: out past the housing, so that neither it nor the sensor ball
  // over it is across his sight, and under the belly when he looks aft.
  mgSightAt: [-0.38, 0.13, 0.3],
};
