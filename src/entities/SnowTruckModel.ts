/**
 * SnowTruckModel.ts — The SNOW TRUCK's rig: the gun truck's cab, bed and weapon station
 * (`truckCab.ts`, `truckBody.ts`, `truckGun.ts`) on four track units (`snowTruckGear.ts`).
 * Owns: `buildSnowTruck`, which segments the drawing is in, and which drop at range.
 * Invariants: `TruckModel.ts`' hold here, its clearances too, the body over the units being
 * the same one. **A unit is one joint, its shape and what is bolted on it a segment each**: the front pair's steers, and its
 * belt and wheels are DRIVEN rather than posed (`HullSegment.run`).
 * Never: decides how far a belt has run, which is the hull's view's; makes a mesh.
 *
 * `y = 0` is the ground under the belts, `+z` the nose and `+x` starboard.
 * Contract: `docs/vehicles.md`.
 */
import { CONFIG } from "../config";
import { viewTeam } from "../core/teamView";
import type { Team } from "./Combatant";
import { Drawing } from "./hullDrawing";
import type { Joint } from "./rigJoints";
import { drawBed, drawNose, WHIP_FEET } from "./truckBody";
import { drawCab } from "./truckCab";
import { SNOW_TRUCK_FRAME } from "./snowTruckFrame";
import { drawAxles, drawUnit, TREAD_SINK, UNIT_LOCK, unitLinks } from "./snowTruckGear";
import { AXLE_Z, TRACK_X } from "./truckFrame";
import { drawGun, drawStation } from "./truckGun";
import { TRUCK_KITS, truckPaints } from "./truckKit";
import { paintRig, resetRigPose, rigTree, segmentOf, whip, type HullSegment, type VehicleRig, type Whip } from "./vehicleRig";

/** The segments that drop at RANGE, as `TankModel.ts`' do. Each name is a `segment` call below. */
const DETAIL: readonly string[] = ["snow-truck-body-fine", "snow-truck-mg-fine", "snow-truck-unit0-fine", "snow-truck-unit1-fine", "snow-truck-unit2-fine", "snow-truck-unit3-fine"];

/**
 * The two aerials' lengths, the long one first. LONG, because length is what makes one
 * read: at the chase camera's distance a mast is a line three pixels wide, and a line
 * has to be long for its bow to be seen. A cantilever's frequency goes as 1/L^2, so the
 * pair ring at two rates off one spring (`CONFIG.vehicles.snowTruck.antenna`).
 */
const ANTENNA_LENGTHS = [2.2, 1.8] as const;

/** How far the map's dirt climbs it, metres: over the arches and no higher, since a side is told by its colour. */
const SOIL = 1.2;

/**
 * Builds one snow truck in a team's colours: its joints, and its segments hung off them —
 * the parts made and merged only by the first one of the page (`segmentOf`).
 *
 * Built once per hardstanding and never disposed inside a round; `resetRigPose` is what a
 * fresh one goes through instead.
 */
export function buildSnowTruck(team: Team): VehicleRig {
  // The kit is the VIEWER's read of this side rather than the authority's index
  // for it. See `core/teamView.ts`.
  const view = viewTeam(team);
  const kit = TRUCK_KITS[view];
  const f = SNOW_TRUCK_FRAME;

  const { tree, body, root } = rigTree("snowTruck");
  const { segments, segment, kit: drawingOf } = segmentOf("snowTruck", view, DETAIL, truckPaints(kit));
  /** One segment of what `draw` gathers. */
  const hang = (name: string, at: Joint, d: Drawing): HullSegment => segment(name, at, d.boxes, d.cyls, d.shapes)!;
  const joint = (name: string, parent: Joint, at: readonly [number, number, number]): Joint => {
    const j = tree.add(name, parent);
    j.position.set(at[0], at[1], at[2]);
    return j;
  };

  // The units and the axles lie on the ground they found, and the body moves against them.
  const hull = tree.add("snow-truck-hull", root);
  // Pressed into the snow on a joint of its own: the simulation replays the guns off `hull`,
  // which must stay where the frame says.
  const running = joint("snow-truck-running", hull, [0, -TREAD_SINK, 0]);
  const units = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([side, end], i) => {
    const at = joint(`snow-truck-unit${i}`, running, [side * TRACK_X, 0, end * AXLE_Z]);
    const [d, fine] = [new Drawing(), new Drawing()];
    drawUnit(d, fine, side < 0 ? -1 : 1, kit);
    return { at, steers: end > 0, segments: [hang(`snow-truck-unit${i}-m`, at, d), hang(`snow-truck-unit${i}-fine`, at, fine)] };
  });
  const gear = new Drawing();
  drawAxles(gear, kit);
  hang("snow-truck-gear", running, gear);

  const sprung = tree.add("snow-truck-sprung", hull);
  {
    const [d, fine] = [new Drawing(), new Drawing()];
    drawCab(d, fine, kit);
    drawNose(d, fine, kit, false);
    drawBed(d, fine, kit);
    hang("snow-truck-body", sprung, d);
    hang("snow-truck-body-fine", sprung, fine);
  }

  const turret = joint("snow-truck-ring", sprung, f.turretAt);
  const mgMount = joint("snow-truck-mg", turret, f.mgMountAt);
  const mgGun = joint("snow-truck-mg-gun", mgMount, f.mgGunAt);
  {
    const [station, gun, fine] = [new Drawing(), new Drawing(), new Drawing()];
    drawStation(station, station, kit);
    drawGun(gun, fine, kit);
    hang("snow-truck-mg-ring", mgMount, station);
    hang("snow-truck-mg-m", mgGun, gun);
    hang("snow-truck-mg-fine", mgGun, fine);
  }
  // Just past the barrel, so a flash lit here is outside it.
  const mgMuzzle = joint("snow-truck-mg-muzzle", mgGun, f.mgMuzzleAt);
  const mgSight = joint("snow-truck-mg-sight", mgGun, f.mgSightAt);

  const mast = (i: number): Whip =>
    whip(tree, segment, {
      name: `snow-truck-whip${i}`,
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
    // A figure a side: turning where it stands, the two run opposite ways.
    setRun: (left, right, steer, _rotor) => {
      const lock = Math.max(-1, Math.min(1, steer)) * UNIT_LOCK;
      units.forEach((u, i) => {
        const run = unitLinks((i & 1) === 0 ? left : right);
        for (const seg of u.segments) seg.run = run;
        if (u.steers) u.at.rotation.y = lock;
      });
    },
    reset: () => resetRigPose(rig, CONFIG.vehicles.snowTruck),
    paint: (wrecked) => paintRig(rig, wrecked),
  };
  return rig;
}
