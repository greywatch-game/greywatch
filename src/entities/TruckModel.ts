/**
 * TruckModel.ts — The gun TRUCK's rig: an Oshkosh JLTV's joints, and its drawing hung
 * off them — four wheels that turn and two that steer, a weapon station on the roof that
 * turns all the way round and climbs, two aerials that bend, a body sprung over its
 * axles, and the charred repaint a wreck takes.
 * Owns: `buildTruck`, which segments the drawing is in, and which of them drop at
 * range. What is IN them is `truckCab.ts`', `truckBody.ts`', `truckGear.ts`' and
 * `truckGun.ts`', and what they are painted in and measured by is `truckKit.ts`'.
 *
 * Invariants:
 * - **A segment is a JOINT** (`vehicleRig.ts`, `render/HullDraw.ts`); a colour is free.
 *   The body and the gun have two each: their masses, and a FINE one of what is bolted
 *   on them, gone before a bolt is a pixel (`DETAIL`).
 * - **There is no body to see, so no part may promise one.** The crew are inside, behind
 *   glass too dark to make a man out through, and the gun is a REMOTE one: no pintle, no
 *   grips, no shield, nowhere to stand.
 * - **The collider is the body** (`CONFIG.vehicles.truck.hull`): everything ends inside
 *   it but the mirrors, and the gun over the roof, whose foot is in it.
 * - **`turret` is INERT**: `spec.gun` is null, so it never turns, and it is there for
 *   `mgMount` to have the parent it has on a tank.
 * - Two joints to a front wheel and not one: a wheel that steered and rolled on the same
 *   joint would roll about an axis the steering had turned.
 *
 * Four clearances. Measure each again if what it names moves (`docs/vehicles.md`).
 * - **The muzzle clears the roof and the bed's frame at `mg.pitchMin`**, by 0.28 m and
 *   0.23.
 * - **The receiver clears the hatch's bolts at `mg.pitchMax`**, by 3 cm, its back end
 *   having swung down and in: which is what the trunnion's height is for.
 * - **The aerials stand 1.8 m and more from the station**, whose muzzle reaches 1.1.
 * - **The gunner's eye is ahead of the sensors' plates at every lay**, so nothing of the
 *   station is across his sight.
 * Never: decides how far a wheel has turned or how hard a mast is bent, which are the
 * hull's view's (`VehicleView`); makes a mesh.
 *
 * `y = 0` is the ground under the tyres, `+z` the nose and `+x` starboard.
 * Contract: `docs/vehicles.md`; how a hull is drawn is `docs/rendering.md`, "The
 * hulls, ours".
 */
import { CONFIG } from "../config";
import { viewTeam } from "../core/teamView";
import type { Team } from "./Combatant";
import { Drawing } from "./hullDrawing";
import type { Joint } from "./rigJoints";
import { drawBed, drawNose, WHIP_FEET } from "./truckBody";
import { drawCab } from "./truckCab";
import { AXLE_Z, TRACK_X, TRUCK_FRAME } from "./truckFrame";
import { drawGear, drawWheel, STEER_LOCK, WHEEL_R } from "./truckGear";
import { drawGun, drawStation } from "./truckGun";
import { TRUCK_KITS, truckPaints } from "./truckKit";
import { paintRig, resetRigPose, rigTree, segmentOf, whip, type HullSegment, type VehicleRig, type Whip } from "./vehicleRig";

/** The segments that drop at RANGE, as `TankModel.ts`' do. Each name is a `segment` call below. */
const DETAIL: readonly string[] = ["truck-body-fine", "truck-mg-fine"];

/**
 * The two aerials' lengths, the long one first. LONG, because length is what makes one
 * read: at the chase camera's distance a mast is a line three pixels wide, and a line
 * has to be long for its bow to be seen. A cantilever's frequency goes as 1/L^2, so the
 * pair ring at two rates off one spring (`CONFIG.vehicles.truck.antenna`).
 */
const ANTENNA_LENGTHS = [2.2, 1.8] as const;

/** How far the map's dirt climbs it, metres: over the arches and no higher, since a side is told by its colour. */
const SOIL = 1.2;

/** One wheel: the joint that STEERS it, on the front pair, and the one that SPINS. */
interface Wheel {
  readonly steer: Joint | null;
  readonly spin: Joint;
}

/**
 * Builds one gun truck in a team's colours: its joints, and its segments hung off them —
 * the parts made and merged only by the first one of the page (`segmentOf`).
 *
 * Built once per hardstanding and never disposed inside a round; `resetRigPose` is what a
 * fresh one goes through instead.
 */
export function buildTruck(team: Team): VehicleRig {
  // The kit is the VIEWER's read of this side rather than the authority's index
  // for it. See `core/teamView.ts`.
  const view = viewTeam(team);
  const kit = TRUCK_KITS[view];
  const f = TRUCK_FRAME;

  const { tree, body, root } = rigTree("truck");
  const { segments, segment, kit: drawingOf } = segmentOf("truck", view, DETAIL, truckPaints(kit));
  /** One segment of what `draw` gathers. */
  const hang = (name: string, at: Joint, d: Drawing): HullSegment => segment(name, at, d.boxes, d.cyls, d.shapes)!;
  const joint = (name: string, parent: Joint, at: readonly [number, number, number]): Joint => {
    const j = tree.add(name, parent);
    j.position.set(at[0], at[1], at[2]);
    return j;
  };

  // The wheels and the arms lie on the ground they found, and the body moves against them.
  const hull = tree.add("truck-hull", root);
  const wheels = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([side, end], i): Wheel => {
    const at = [side * TRACK_X, WHEEL_R, end * AXLE_Z] as const;
    const steer = end > 0 ? joint(`truck-steer${i}`, hull, at) : null;
    const spin = joint(`truck-wheel${i}`, steer ?? hull, steer ? [0, 0, 0] : at);
    const d = new Drawing();
    drawWheel(d, side < 0 ? -1 : 1, kit);
    hang(`truck-wheel${i}-m`, spin, d);
    return { steer, spin };
  });
  const gear = new Drawing();
  drawGear(gear, kit);
  hang("truck-gear", hull, gear);

  const sprung = tree.add("truck-sprung", hull);
  {
    const [d, fine] = [new Drawing(), new Drawing()];
    drawCab(d, fine, kit);
    drawNose(d, fine, kit);
    drawBed(d, fine, kit);
    hang("truck-body", sprung, d);
    hang("truck-body-fine", sprung, fine);
  }

  const turret = joint("truck-ring", sprung, f.turretAt);
  const mgMount = joint("truck-mg", turret, f.mgMountAt);
  const mgGun = joint("truck-mg-gun", mgMount, f.mgGunAt);
  {
    const [station, gun, fine] = [new Drawing(), new Drawing(), new Drawing()];
    drawStation(station, station, kit);
    drawGun(gun, fine, kit);
    hang("truck-mg-ring", mgMount, station);
    hang("truck-mg-m", mgGun, gun);
    hang("truck-mg-fine", mgGun, fine);
  }
  // Just past the barrel, so a flash lit here is outside it.
  const mgMuzzle = joint("truck-mg-muzzle", mgGun, f.mgMuzzleAt);
  const mgSight = joint("truck-mg-sight", mgGun, f.mgSightAt);

  const mast = (i: number): Whip =>
    whip(tree, segment, {
      name: `truck-whip${i}`,
      parent: sprung,
      foot: WHIP_FEET[i],
      length: ANTENNA_LENGTHS[i],
      longest: ANTENNA_LENGTHS[0],
      phase: i * 2.1,
      color: kit.gunmetal,
      taper: [0.045, 0.036, 0.022],
      cap: [0.05, 0.05],
    });
  const antennae: readonly Whip[] = [mast(0), mast(1)];

  const rig: VehicleRig = {
    tree, body, root, hull, sprung, turret,
    // No main gun, which the rest of the game reads as `Vehicle.armed`.
    gun: null,
    muzzle: null,
    mgMount, mgGun, mgMuzzle, mgSight,
    antennae, segments, kit: drawingOf(tree, root, SOIL), enabled: true, charred: false,
    // The front pair turn with the stick as well as with the road, and no rotor turns here.
    setRun: (left, right, steer, _rotor) => {
      const lock = Math.max(-1, Math.min(1, steer)) * STEER_LOCK;
      wheels.forEach((w, i) => {
        w.spin.rotation.x = turnOf(((i & 1) === 0 ? left : right) / WHEEL_R);
        if (w.steer) w.steer.rotation.y = lock;
      });
    },
    reset: () => resetRigPose(rig, CONFIG.vehicles.truck),
    paint: (wrecked) => paintRig(rig, wrecked),
  };
  return rig;
}

/** An angle within one turn, whichever way it has run. */
function turnOf(angle: number): number {
  const turn = Math.PI * 2;
  return ((angle % turn) + turn) % turn;
}
