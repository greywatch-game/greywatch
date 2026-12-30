/**
 * TankModel.ts — The TANK's rig: a Leopard 2A6's joints, and its drawing hung off
 * them — a turret and a gun that turn, a cupola gun that turns independently of
 * both, tracks that run over wheels that turn, two antennae that bend, and the
 * charred repaint a wreck takes.
 * Owns: `buildTank`, which segments the drawing is in, and which of them drop at
 * range. What is IN them is `tankGear.ts`', `tankHull.ts`' and `tankTurret.ts`',
 * and what they are painted in `tankKit.ts`'.
 *
 * Invariants:
 * - **A segment is a JOINT, and what it costs is one more rank to draw**
 *   (`vehicleRig.ts`, `render/HullDraw.ts`); a colour is free. Each of the big
 *   joints has two: its masses, and a FINE one of what is bolted on them, which is
 *   gone before a bolt is a pixel (`DETAIL`). What is left is the silhouette.
 * - **The drawn hull is built to the collider's own extents**
 *   (`CONFIG.vehicles.tank.hull`), so the box a round stops on and the shape a
 *   player aims at cannot drift apart: its skirts are the box's sides and its roof
 *   the box's top.
 * - **Every joint between the collider and a muzzle is `tankFrame.ts`' number**,
 *   which the authority replays a muzzle from without importing a drawing. This
 *   file places its joints from them, so the two cannot disagree.
 * - **Nothing here is emissive**, and no insignia is a real army's: it is a type's
 *   CONSTRUCTION, worn by both sides.
 * Never: decides how far a track has run or how hard a mast is bent, which are the
 * hull's view's (`VehicleView`); makes a mesh.
 *
 * `+Z is forward`, matching the yaw convention everywhere else in the game
 * (`forward = (sin(yaw), 0, cos(yaw))`), and `y = 0` is the bottom of the
 * tracks — the point the ground probe puts on the floor.
 * Contract: `docs/vehicles.md`; how a hull is drawn is `docs/rendering.md`, "The
 * hulls, ours".
 */
import { CONFIG } from "../config";
import { viewTeam } from "../core/teamView";
import type { Team } from "./Combatant";
import { Drawing } from "./hullDrawing";
import type { Joint } from "./rigJoints";
import { TANK_FRAME, TANK_GUN } from "./tankFrame";
import { drawGear, gearLinks } from "./tankGear";
import { drawHull } from "./tankHull";
import { TANK_KITS, tankPaints } from "./tankKit";
import { antennaFoot, drawGun, drawMg, drawMgRing, drawTurret } from "./tankTurret";
import { paintRig, resetRigPose, rigTree, segmentOf, whip, type HullSegment, type VehicleRig, type Whip } from "./vehicleRig";

/**
 * The segments that drop at RANGE: drawn only while the whole tank's measure
 * projects at or above `CONFIG.graphics.culling.hullDetail` (`vehicleRig.ts`'
 * `HullKitSegment.detail`). Each name is a `segment` call below.
 */
const DETAIL: readonly string[] = ["tank-gear-fine", "tank-hull-fine", "tank-turret-fine", "tank-mg-ring"];

/**
 * The two whip antennae's lengths in metres, the long one first. A cantilever's
 * natural frequency goes as 1/L^2, so the ratio between them is the whole of why
 * the pair never swing in step: one config spring (`CONFIG.vehicles.tank.antenna`)
 * is scaled by it rather than the short mast being given figures of its own.
 */
const ANTENNA_LENGTHS = [1.5, 1.2] as const;

/**
 * Builds one tank in a team's colours: its joints, and its segments hung off
 * them — the parts made and merged only by the first tank of the page
 * (`segmentOf`), every later one hanging the same segments without making one.
 *
 * Built once per hardstanding and never disposed inside a round, as the bot rig
 * pool is; `resetRigPose` is what a fresh one goes through instead.
 */
export function buildTank(team: Team): VehicleRig {
  // The kit is the VIEWER's read of this side rather than the authority's index
  // for it. See `core/teamView.ts`.
  const view = viewTeam(team);
  const kit = TANK_KITS[view];
  const f = TANK_FRAME;

  const { tree, body, root } = rigTree("tank");
  const { segments, segment, kit: drawingOf } = segmentOf("tank", view, DETAIL, tankPaints(kit));
  /** One segment of what `draw` gathers. */
  const hang = (name: string, joint: Joint, d: Drawing): HullSegment => segment(name, joint, d.boxes, d.cyls, d.shapes)!;
  const joint = (name: string, parent: Joint, at: readonly [number, number, number]): Joint => {
    const j = tree.add(name, parent);
    j.position.set(at[0], at[1], at[2]);
    return j;
  };

  // A track lies on the ground its contacts found, and the body is what moves
  // against it: so the running gear is on `hull` and everything else on `sprung`.
  const hull = tree.add("tank-hull", root);
  const gear = ([-1, 1] as const).map((side) => {
    const [d, fine] = [new Drawing(), new Drawing()];
    drawGear(d, fine, side, kit);
    return [hang("tank-gear", hull, d), hang("tank-gear-fine", hull, fine)];
  });

  const sprung = tree.add("tank-sprung", hull);
  {
    const [d, fine] = [new Drawing(), new Drawing()];
    drawHull(d, fine, kit);
    hang("tank-hull-m", sprung, d);
    hang("tank-hull-fine", sprung, fine);
  }

  const turret = joint("tank-turret", sprung, f.turretAt);
  {
    const [d, fine] = [new Drawing(), new Drawing()];
    drawTurret(d, fine, kit);
    hang("tank-turret-m", turret, d);
    hang("tank-turret-fine", turret, fine);
  }

  const mgMount = joint("tank-mg-mount", turret, f.mgMountAt);
  const ring = new Drawing();
  drawMgRing(ring, kit);
  hang("tank-mg-ring", mgMount, ring);
  const mgGun = joint("tank-mg-gun", mgMount, f.mgGunAt);
  const mg = new Drawing();
  drawMg(mg, kit);
  hang("tank-mg-m", mgGun, mg);
  // Just past the barrel, so a flash lit here is outside it.
  const mgMuzzle = joint("tank-mg-muzzle", mgGun, f.mgMuzzleAt);
  // Where the commander's eye would be, over the receiver on the bore's own upright
  // plane: a pintle gun has no optic to draw, the man holding it being the sight.
  const mgSight = joint("tank-mg-sight", mgGun, f.mgSightAt);

  // Two links a mast, because one pivoting at its foot is a lever and what a mast
  // does is bow. The only moving part on the vehicle that reports on the DRIVE: the
  // tracks say it is moving and the masts say how hard.
  const mast = (i: number): Whip =>
    whip(tree, segment, {
      name: `tank-whip${i}`,
      parent: turret,
      foot: antennaFoot(i),
      length: ANTENNA_LENGTHS[i],
      longest: ANTENNA_LENGTHS[0],
      phase: i * 2.1,
      color: kit.gunmetal,
      taper: [0.042, 0.034, 0.022],
      cap: [0.045, 0.04],
    });
  const antennae: readonly [Whip, Whip] = [mast(0), mast(1)];

  const gun = joint("tank-gun", turret, TANK_GUN.at);
  const barrel = new Drawing();
  drawGun(barrel, kit);
  hang("tank-gun-m", gun, barrel);
  // Just past the barrel, so a shell fired from here starts outside the hull's own
  // collider box.
  const muzzle = joint("tank-muzzle", gun, TANK_GUN.muzzleAt);

  const rig: VehicleRig = {
    tree, body, root, hull, sprung, turret, gun, muzzle,
    mgMount, mgGun, mgMuzzle, mgSight,
    antennae, segments, kit: drawingOf(tree, root), enabled: true, charred: false,
    // A figure a TRACK and not a hull: a tank pivoting on the spot has one of them
    // going each way, which is the read that says "tracks" rather than "wheels".
    setRun: (left, right, _steer, _rotor) => {
      for (const seg of gear[0]) seg.run = gearLinks(left);
      for (const seg of gear[1]) seg.run = gearLinks(right);
    },
    reset: () => resetRigPose(rig, CONFIG.vehicles.tank),
    paint: (wrecked) => paintRig(rig, wrecked),
  };
  return rig;
}
