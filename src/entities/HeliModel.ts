/**
 * HeliModel.ts — The HELICOPTER's rig: an AH-1Z Viper's joints, and its drawing hung
 * off them — two rotors that turn, a chin gun that turns all the way round and climbs,
 * two aerials that bend, a body sprung on its skids, and the charred repaint a wreck
 * takes.
 * Owns: `buildHeli`, which segments the drawing is in, and which of them drop at
 * range. What is IN them is `heliHull.ts`', `heliPower.ts`' and `heliArms.ts`', and
 * what they are painted in and measured by is `heliKit.ts`'.
 *
 * Invariants:
 * - **A segment is a JOINT** (`vehicleRig.ts`, `render/HullDraw.ts`); a colour is
 *   free. The skids, the body and the rotor have two each: their masses, and a FINE
 *   one of what is bolted on them, gone before a bolt is a pixel (`DETAIL`).
 * - **There is no body to see, so no part may promise one.** The canopy is too dark to
 *   make a man out through, there is no door standing open, and the gun is a TURRET,
 *   which needs nobody at it.
 * - **The collider is the airframe and not the disc**, since a round may not stop on
 *   air. What the disc has in the world is `drive.collideRadius`, at the mast
 *   (`drive.collideFore`). Of the airframe, only a wing's tip is outside the box
 *   (`heliArms.ts`), and the end of the skid under the tail.
 * - **`turret` is INERT**: `spec.gun` is null, so it never turns, and it is there for
 *   `mgMount` to have the parent it has on a tank.
 *
 * Five clearances. Measure each again if what it names moves (`docs/vehicles.md`).
 * - **The blades turn at `HUB_Y`, 3.25, over everything**: the pylon and what stands
 *   on it end at 3.0. The tail rotor's disc begins 0.6 m behind where the main one ends.
 * - **The muzzle clears the PAD at `mg.pitchMin`**, by 7 cm: a bot will lay the gun as
 *   far down as it goes on an aircraft standing on its skids, and a muzzle under the
 *   ground is a round spawned in it.
 * - **The belly clears the barrels at `mg.pitchMax`, laid AFT**: they reach 0.96 up at
 *   0.63 behind the trunnion, so nothing within that of it is lower than 0.98.
 * - **The sensor ball clears them laid AHEAD**, its foot at 0.98 for the same reason.
 * - **The gunner's eye is outside the housing and under the belly at every lay**, so
 *   neither is ever across his sight but the belly over it, looking aft.
 * Never: decides how far a rotor has turned or how hard a mast is bent, which are the
 * hull's view's (`VehicleView`); makes a mesh.
 *
 * `y = 0` is the ground under the skids, `+z` the nose and `+x` starboard.
 * Contract: `docs/vehicles.md`; how a hull is drawn is `docs/rendering.md`, "The
 * hulls, ours".
 */
import { CONFIG } from "../config";
import { viewTeam } from "../core/teamView";
import type { Team } from "./Combatant";
import { drawGun, drawTurret, drawWings } from "./heliArms";
import { HELI_FRAME } from "./heliFrame";
import { drawAirframe, drawSkids, WHIP_FEET } from "./heliHull";
import { HELI_KITS, heliPaints, HUB_Y, MAST_Z, TAIL_AT } from "./heliKit";
import { drawPower, drawRotor, drawTailRotor, TAIL_GEAR } from "./heliPower";
import { Drawing } from "./hullDrawing";
import type { Joint } from "./rigJoints";
import { paintRig, resetRigPose, rigTree, segmentOf, whip, type HullSegment, type VehicleRig, type Whip } from "./vehicleRig";

/** The segments that drop at RANGE, as `TankModel.ts`' do. Each name is a `segment` call below. */
const DETAIL: readonly string[] = ["heli-skid-fine", "heli-body-fine", "heli-rotor-fine"];

/** The two aerials' lengths, the long one first: a pair that answer at two rates read as springs and not as one animation. */
const ANTENNA_LENGTHS = [0.66, 0.5] as const;

/**
 * How far the map's dirt climbs it, metres: over the skids and the gun, and no more
 * than a stain under the belly. A side is told by its colour, and the nose is what is
 * met first.
 */
const SOIL = 1.2;

/**
 * Builds one helicopter in a team's colours: its joints, and its segments hung off
 * them — the parts made and merged only by the first one of the page (`segmentOf`).
 *
 * Built once per hardstanding and never disposed inside a round; `resetRigPose` is
 * what a fresh one goes through instead.
 */
export function buildHeli(team: Team): VehicleRig {
  // The kit is the VIEWER's read of this side rather than the authority's index
  // for it. See `core/teamView.ts`.
  const view = viewTeam(team);
  const kit = HELI_KITS[view];
  const f = HELI_FRAME;

  const { tree, body, root } = rigTree("heli");
  const { segments, segment, kit: drawingOf } = segmentOf("heli", view, DETAIL, heliPaints(kit));
  /** One segment of what `draw` gathers. */
  const hang = (name: string, at: Joint, d: Drawing): HullSegment => segment(name, at, d.boxes, d.cyls, d.shapes)!;
  const joint = (name: string, parent: Joint, at: readonly [number, number, number]): Joint => {
    const j = tree.add(name, parent);
    j.position.set(at[0], at[1], at[2]);
    return j;
  };

  // The skids lie on the ground they found and the body is what moves against them,
  // which is what makes a landing one: it settles, and comes back up.
  const hull = tree.add("heli-hull", root);
  {
    const [d, fine] = [new Drawing(), new Drawing()];
    drawSkids(d, fine, kit);
    hang("heli-skid", hull, d);
    hang("heli-skid-fine", hull, fine);
  }

  const sprung = tree.add("heli-sprung", hull);
  {
    const [d, fine] = [new Drawing(), new Drawing()];
    drawAirframe(d, fine, kit);
    drawPower(d, fine, kit);
    drawWings(d, fine, kit);
    hang("heli-body", sprung, d);
    hang("heli-body-fine", sprung, fine);
  }

  const mainRotor = joint("heli-rotor", sprung, [0, HUB_Y, MAST_Z]);
  {
    const [d, fine] = [new Drawing(), new Drawing()];
    drawRotor(d, fine, kit);
    hang("heli-rotor", mainRotor, d);
    hang("heli-rotor-fine", mainRotor, fine);
  }
  const tailRotor = joint("heli-tail-rotor", sprung, TAIL_AT);
  const tail = new Drawing();
  drawTailRotor(tail, kit);
  hang("heli-tail-rotor", tailRotor, tail);

  const turret = joint("heli-ring", sprung, f.turretAt);
  const mgMount = joint("heli-mg-mount", turret, f.mgMountAt);
  const housing = new Drawing();
  drawTurret(housing, kit);
  hang("heli-mg-ring", mgMount, housing);
  const mgGun = joint("heli-mg-gun", mgMount, f.mgGunAt);
  const barrels = new Drawing();
  drawGun(barrels, kit);
  hang("heli-mg", mgGun, barrels);
  // Just past the barrels, so a flash lit here is outside them.
  const mgMuzzle = joint("heli-mg-muzzle", mgGun, f.mgMuzzleAt);
  const mgSight = joint("heli-mg-sight", mgGun, f.mgSightAt);

  const mast = (i: number): Whip =>
    whip(tree, segment, {
      name: `heli-whip${i}`,
      parent: sprung,
      foot: WHIP_FEET[i],
      length: ANTENNA_LENGTHS[i],
      longest: ANTENNA_LENGTHS[0],
      phase: i * 2.1,
      color: kit.gunmetal,
      taper: [0.036, 0.028, 0.018],
    });
  const antennae: readonly Whip[] = [mast(0), mast(1)];

  const rig: VehicleRig = {
    tree, body, root, hull, sprung, turret,
    // No main gun, which the rest of the game reads as `Vehicle.armed`: a pilot has
    // no trigger, and the gun marker follows the chin gun in both seats.
    gun: null,
    muzzle: null,
    mgMount, mgGun, mgMuzzle, mgSight,
    antennae, segments, kit: drawingOf(tree, root, SOIL), enabled: true, charred: false,
    // The skids do not run, so how far each side has covered says nothing here.
    setRun: (_left, _right, _steer, rotor) => {
      mainRotor.rotation.y = turnOf(rotor);
      tailRotor.rotation.x = turnOf(rotor * TAIL_GEAR);
    },
    reset: () => resetRigPose(rig, CONFIG.vehicles.heli),
    paint: (wrecked) => paintRig(rig, wrecked),
  };
  return rig;
}

/** An angle within one turn, whichever way it has run. */
function turnOf(angle: number): number {
  const turn = Math.PI * 2;
  return ((angle % turn) + turn) % turn;
}
