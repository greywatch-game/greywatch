/**
 * vehicleRig.ts — What every vehicle's DRAWING is, whatever kind it is, and
 * the helpers every model is drawn with.
 * Owns: the `VehicleRig` contract — the joints a hull's VIEW writes, the
 * segments hung off them and the three closures it calls — plus
 * `Box`/`Cyl`/`Shape`, the merge every model owes, the KITS (one drawing a
 * model, built by the first rig of it, and its colours a view: `HullKit`,
 * `segmentOf`) and their one palette (`hullPalette`), the one way a whip
 * antenna is built (`whip`), the one pose a rig is reset to
 * (`resetRigPose`), the one way a rig is composed (`composeHull`) and its
 * drawing written (`writeHullDrawing`), switched (`setHullRigEnabled`) and
 * painted (`paintRig`), and the hull's one whole-hull MEASURE
 * (`HullMeasure`, `measureHull`) with the DETAIL flag on a kit's segments
 * that the detail tier swaps by (`BABYLON_EXIT.md` X4.2c) — the measure
 * also what the draw distance's fade is asked of (X4.2d).
 * Owns NO numbers. `TankModel.ts`, `TruckModel.ts` and `HeliModel.ts` are the
 * ART, one file per kind; this is the shape they all come out in, and the one
 * thing `entities/VehicleView.ts` poses. CLIENT-only: `entities/Vehicle.ts`
 * has never heard of it — the simulation reads a `HullFrame` and writes a
 * `HullPose`, and the view copies the pose onto these joints.
 *
 * **A hull's geometry is PARTS until `segment` merges it**: a box or a cylinder
 * is a `Part` on `src/geometry/`'s generators, a `Shape` is a `Part` from
 * `facet.ts`, `platework.ts` or `trackLoop.ts`, and each `segment` call is ONE
 * SEGMENT, whatever colours are in it: a vertex says which of the model's
 * colours it wears. So **what a hull costs is its MOVING PARTS**, and a colour is
 * free. NO hull is a mesh: what a segment LOOKS like is built once a model, by
 * the first rig of it, every later one hanging the segments without making a
 * part, and a side is a table of colours over them (`HullKit.paints`). Our
 * renderer draws every hull as an instance of its kit (`render/HullDraw.ts`).
 *
 * **A colour may say what it is a coat OF** (`HullPaint`): the painted marks on
 * it, whether its edges are worn, and so whether the map's dirt climbs it
 * (`docs/rendering.md`, "The hulls, ours"). One that says nothing is a flat fill.
 *
 * **A part may RUN or TURN without a joint** (`HullDrive`): a belt's links and
 * the wheels under them are one segment a side, moved in the vertex stage by how
 * far that side has gone (`HullSegment.run`). A joint is for what is POSED.
 *
 * **A hull has a DETAIL TIER, and it is data on the MODEL** (`BABYLON_EXIT.md`
 * X4.2c, `PERF_PLAN.md` A3): each model names the `segment` calls that drop
 * at range (its `DETAIL` list, handed to `segmentOf`), every segment those
 * calls make is flagged (`HullKitSegment.detail`), and a hull whose whole
 * MEASURE projects under `CONFIG.graphics.culling.hullDetail` this frame
 * (`WorldCulling.keepsDetail`) draws without them — its REDUCED set, the
 * same kit with those segments written as nothing (`writeHullDrawing`). The
 * measure is the kit's, one sphere a hull (`HullMeasure`); it decides the
 * swap, and since X4.2d the draw distance's FADE is measured to its centre
 * (`WorldCulling.hullFade`) — never a drop by SIZE. **The size gate stays
 * PER SEGMENT under both** (decided 2026-10-31): a segment of a hull drawn
 * in full, or fading, is still gated one by one, as it always was, and no
 * hull is dropped whole by its size.
 *
 * **The JOINTS are OURS**: a `JointTree` (`rigJoints.ts`) whose first joint is
 * the collider box's own frame (`body`, which the view stands at the hull's
 * `pos` and turns `yaw`) and whose second is the model's `root`, each joint's
 * world a float32 matrix the rig owns, composed fresh off the channels.
 * `composeHull` composes the tree and `writeHullDrawing` writes each segment's
 * world (its joint's) for the drawing, once a frame from `Game` — the compose in
 * `fadeHulls` (the cull span), the write in `drawHulls` — after every write and
 * before the frame's render (`SceneFrame.render`). The muzzles and the sight are
 * joints with no segment, which nothing in the game reads: the simulation
 * replays them off the record (`hullFrame.ts`' `hullPointToRef`), the same chain
 * these compose.
 *
 * ## The rig is CLOSED over its own model, which is what buys the second kind
 *
 * A tank's running gear is two belts of scrolling links and a truck's is four
 * wheels that turn and two that steer, and no interface over both of those is
 * anything but a lie in one direction. So the rig does not DESCRIBE its running
 * gear at all — it carries `setRun`, a closure its own builder made, and
 * `VehicleView` hands it the figures the hull tells it (how far each side has
 * covered, how hard the stick is over, how far the rotor has turned) without
 * ever learning which of the kinds it is drawing. `reset` and `paint` are the
 * same bargain for the respawn and the wreck.
 *
 * That is why there is no `kind` field here and no branch in `Vehicle` or its
 * view: what a vehicle IS lives in `config/vehicles.ts` as a `VehicleSpec`,
 * in a frame file as a `HullFrame` and in a model file as this — the first two
 * married once in `entities/vehicleKinds.ts`, the third keyed by the same kind
 * in `entities/vehicleModels.ts`.
 *
 * ## What a model must state, because `Vehicle` cannot see the geometry
 *
 * A `HullFrame` (`entities/hullFrame.ts`): the three extents the drive cannot
 * do without — `gauge`, `contactReach`, `wheelReach`, all DRAWING decisions —
 * and the offsets of every joint between the collider box and a muzzle, which
 * the simulation replays as numbers rather than reading off these joints. Each
 * kind's lives in a Babylon-free frame file of its own (`tankFrame.ts`,
 * `truckFrame.ts`, `heliFrame.ts`) that its model IMPORTS and places its
 * joints FROM, and `entities/vehicleKinds.ts` hands it to the hull beside the
 * spec, so neither `Vehicle` nor the authority imports a model file.
 *
 * ## Two rules every model owes, both inherited and both already broken once
 *
 * - **Nothing emissive.** Written when the glow's `noGlow` exclusion was a
 *   one-shot scan at construction, which a hull built per round could never
 *   join. Since `BABYLON_EXIT.md` X4.2b a hull is drawn by the matte cel
 *   program alone (`render/hullProgram.ts`), with no emissive program and
 *   nothing in the glow's mask, so a glowing part is a program and a mask
 *   draw nobody has built — still a look nobody has chosen.
 * - **Nothing pickable.** Nothing of a hull is pickable — there is no mesh of
 *   one to pick — and nothing in the game picks one: what a hull is to a body
 *   and to a round is `Vehicle.rayBox`, off its own fields. A pickable visual
 *   would put the hitscan's wall ray, the bots' LOS and the ground probe on
 *   sixty triangles of track link.
 *
 * `segmentOf` enforces both by construction, which is why no model may build
 * a segment any other way — a model hands it parts, never meshes.
 *
 * ## Licence
 *
 * The bounding-sphere arithmetic only — `kitSegment`'s and `restMeasure`'s
 * centre and radius, and the world sphere `writeHullDrawing` writes — is
 * restated from Babylon.js 9.28 (`Maths/math.functions.js`'
 * `extractMinAndMax`, and `Culling/boundingSphere.js`' `reConstruct` and
 * `_update`), which is licensed under the Apache License, Version 2.0
 * (`licenses/babylonjs.md`; https://www.apache.org/licenses/LICENSE-2.0).
 * "Babylon.js — Copyright 2023 The Babylon.js team" (its NOTICE). Changes
 * from the original: positions and matrices in place of a mesh, and
 * `restMeasure`'s extent taken over a whole kit at rest in its root's frame.
 */
import type { VehicleSpec } from "../config/vehicles";
import { CONFIG } from "../config";
import { GeometryBuffer } from "../geometry/buffer";
import { createBox, createCylinder } from "../geometry/primitives";
import { Matrix, Vector3 } from "../math";
import { mergeParts, Part } from "../world/parts";
import { surfaceIndex, type SurfaceKind } from "../world/surfaceKinds";
import { type Joint, JointTree } from "./rigJoints";
import { FAR, wornEdges } from "./wornEdges";

/**
 * `[width, height, depth, x, y, z, colour, rotX?, rotY?]`, as `SoldierModel`'s
 * with one rotation added.
 *
 * **`rotY` is what a faceted turret is made of.** Everything in the first
 * version was axis-aligned, and an axis-aligned box is a slab whichever way you
 * look at it: the turret came out as a crate with a pipe in it. A plate turned
 * about Y is a cheek, and two of them meeting at the mantlet are the wedge that
 * says "turret" from the front — the same trick the glacis plays with `rotX`,
 * in the other axis.
 */
export type Box = [
  number,
  number,
  number,
  number,
  number,
  number,
  string,
  number?,
  number?,
];

/**
 * `[diameter, length, x, y, z, colour, axis, diameterTop?]` — the round parts.
 *
 * **A road wheel is the reason this exists.** The first version drew them as
 * boxes, which is a bulldozer's running gear: the one silhouette cue that says
 * "tracked vehicle" is a row of DISCS, and a square wheel reads as a hatch in
 * the side of the track. A twelve-sided cylinder is forty-odd triangles
 * against a box's twelve, and both are free — a vehicle's cost is the colours
 * it merges to, and a round wheel merges into the same segment a square one did.
 */
export type Cyl = [
  number,
  number,
  number,
  number,
  number,
  string,
  "x" | "y" | "z",
  number?,
];

/**
 * How a part moves with the ground under its side of the hull, in the vertex
 * stage: a `belt`, whose every corner carries the way to the same corner of the
 * next link (`step`, xyz a vertex) and its place on its painted marks (`marks`,
 * xy a vertex), so every link is the same one; or a `wheel`, turned about the
 * axle at `y`, `z` by `turn` radians a link.
 */
export type HullDrive =
  | { readonly belt: { readonly step: ArrayLike<number>; readonly marks: ArrayLike<number> } }
  | { readonly wheel: { readonly y: number; readonly z: number; readonly turn: number } };

/**
 * `[part, colour, drive?]` — for the shapes neither a box nor a cylinder can be:
 * a profile extruded, a solid between two faces, a rod laid at an angle
 * (`facet.ts`), a turned dish, a plate (`platework.ts`), a belt (`trackLoop.ts`).
 * In the segment's own frame, free to carry a position and rotation of its own,
 * and it must have positions, normals and uvs, as every box has. A part given as
 * a FUNCTION is made only by the build that draws it: a hull is built every
 * round, and its drawing once. A driven part stands where it is, untransformed.
 */
export type Shape = readonly [part: Part | (() => Part), color: string, drive?: HullDrive | (() => HullDrive)];

/** A colour, and what it is a coat of. */
export interface HullPaint {
  readonly hex: string;
  /** Which painted marks lie on it (`world/surfaceKinds.ts`), and that the map's dirt does; absent is a flat fill. */
  readonly kind?: SurfaceKind;
  /** Rubbed to the metal along its edges (`wornEdges.ts`). */
  readonly worn?: boolean;
}

/** A model's colours by what they are FOR, the same names in both views; a bare hex is a flat fill. */
export type HullPaints = Readonly<Record<string, string | HullPaint>>;

/**
 * What a destroyed hull is repainted in. One colour for the whole vehicle —
 * a wreck has no team, which is the point of it not keeping its accent: the
 * thing standing in the street after the fire is cover, and cover belongs to
 * whoever is behind it.
 *
 * Shared by both models rather than stated twice, because a burnt-out truck and
 * a burnt-out tank are the same object to everybody who walks past one.
 */
const CHARRED = "#221f1c";

/**
 * One whip antenna, drawn as two links because a rigid rod cannot bow.
 *
 * The lower link turns at the mast foot and the upper hangs off its top, so the
 * pair describe a CURVE rather than a lever — which is the whole read, and the
 * reason segments were spent on the only parts of a vehicle that are not rigid.
 * `HullWhips` owns how far each is bent and `setAntennaBend` is what that
 * looks like, exactly the split the view's run and `setRun` have.
 */
export interface Whip {
  /** Turns at the mast foot. Takes `antenna.baseShare` of the bend. */
  base: Joint;
  /** Hangs off the base's top and finishes the bow, LAGGING behind it. */
  tip: Joint;
  /**
   * How much faster this mast answers than the model's LONGEST.
   *
   * A cantilever's natural frequency goes as 1/L^2, so a short mast is stiffer
   * than a long one by the square of the length ratio and nothing about it is
   * tuned separately: one config spring is scaled by this. It is on the WHIP
   * rather than in a table beside `Vehicle` because the lengths are a drawing
   * decision, and a model with one mast or three states what it has.
   */
  rate: number;
  /**
   * Where this whip is in the gust, so a pair are not stirred in lockstep by a
   * wind that is one wind. Radians of phase, and arbitrary — a pair that DID
   * swing in step would read as one animation playing twice.
   */
  phase: number;
}

/** One SEGMENT of a hull: the joint it hangs off, whose world it is drawn at. */
export interface HullSegment {
  readonly joint: Joint;
  /**
   * How far its driven parts (`HullDrive`) have run, in LINKS of the belt —
   * wrapped by its model at a number every wheel goes into whole. 0 on a segment
   * with nothing driven.
   */
  run: number;
}

/**
 * One segment of a kit's DRAWING: its geometry in its joint's frame, and its
 * bounding sphere there — the midpoint of its vertices' extent and half that
 * extent's diagonal: what a hull's segments are ORDERED by (`Game.hullPull`) and
 * SIZE-GATED by (`WorldCulling.keepsSphere`).
 *
 * A vertex's `uvs2` is its WORD (`hullWord`) and its distance to its triangle's
 * third worn edge, its `uvs` the distances to the other two; and its `colors` are
 * `(-, -, how far it stands in the dirt, 1)`, or for a driven part what drives it.
 */
export interface HullKitSegment {
  readonly name: string;
  readonly geometry: GeometryBuffer;
  readonly centre: Vector3;
  readonly radius: number;
  /**
   * Whether it is DETAIL — made by one of the `segment` calls its model names
   * as dropping at range (the model's `DETAIL` list): drawn only while the
   * whole hull's MEASURE (`HullKit.measure`) projects at or above
   * `CONFIG.graphics.culling.hullDetail`, and while it is, under the size gate
   * per segment like any other.
   */
  readonly detail: boolean;
}

/**
 * A hull's whole-hull MEASURE in its ROOT joint's frame (`VehicleRig.root`:
 * upright, under the collider box's frame, the bottom of the running gear at
 * y = 0): the bounding sphere of its kit's every vertex as the model built
 * them, the joints at rest — the midpoint of that extent and half its
 * diagonal. A SIZE, not a bound: a turret turned or a gun laid does not move it,
 * and nothing culls by it. What the detail tier's swap is asked of, and the draw
 * distance's fade measured to — never a drop by size: the size gate stays per
 * segment (decided 2026-10-31).
 */
export interface HullMeasure {
  readonly centre: Vector3;
  readonly radius: number;
}

/**
 * One kind's drawing in one side's colours. The segments are the MODEL's, the
 * same objects in both views, in the order its `segment` calls made them, which
 * is the tie-break of the front-to-back sort; the colours are the side's.
 */
export interface HullKit {
  /** `${model}|${view}`, the registry's key. */
  readonly key: string;
  readonly segments: readonly HullKitSegment[];
  /** The colours a vertex's word counts into, in the order of the model's `HullPaints`. */
  readonly paints: readonly string[];
  /** The whole hull's one measure (`HullMeasure`), which the detail tier swaps by. */
  readonly measure: HullMeasure;
}

/** Bits a vertex's surface kind is above its colour in its word, and its drive above that. */
export const HULL_KIND_SHIFT = 6;
export const HULL_DRIVE_SHIFT = 12;
/** A vertex's drive: a belt's link, or a wheel. 0 is neither. */
export const HULL_BELT = 1;
export const HULL_WHEEL = 2;

/**
 * A built vehicle: the joints that move, the segments that draw, the three
 * extents the physics needs off the drawing, and what to do to all of it when
 * the hull respawns or burns.
 */
export interface VehicleRig {
  /**
   * Every joint below, parents first: OUR hierarchy (`rigJoints.ts`), each
   * world a float32 matrix the rig owns (`BABYLON_EXIT.md` X4.2a). Our
   * renderer draws the segments off them (X4.2b), and no part of this rig is a
   * node or a mesh.
   */
  tree: JointTree;
  /**
   * The collider box's own frame — what the view's invisible body box was
   * until X4.2a: stood at the hull's `pos` (the box's centre) and turned
   * `yaw`, by the view and nothing else. The tree's first joint; `root` hangs
   * off it.
   */
  body: Joint;
  /** Hung half a hull below `body` (`hullPointToRef`'s `drop`), by the view. */
  root: Joint;
  /**
   * The lean onto the GROUND, and nothing else. Separate from `root` because
   * the pitch and roll are a picture and the yaw is a rule: the collider box
   * never tilts, so anything reading the hull's heading reads `root` and gets
   * an angle that has no suspension in it.
   *
   * The RUNNING GEAR hangs off this and not off `sprung`: a track (or a tyre)
   * lies on the ground its contacts found, and the body is what moves against
   * it. **That is why the SUSPENSION's lean is not written here** — a
   * weight-transfer pitch on this joint rotates the running gear with it and
   * drives one end of the vehicle under the road. See `sprung`.
   */
  hull: Joint;
  /**
   * The sprung mass — everything the springs carry, and therefore everything
   * the springs may move: `HullSprings.flexHeave` holds its Y and
   * `HullSprings.flexSuspension` its pitch and roll, all three in the frame
   * of the `hull` joint it hangs off, so a compressing body compresses along its
   * OWN up axis rather than the world's.
   *
   * Splitting it off the running gear is the whole of what makes the travel
   * visible: a body that took its wheels down with it would drive them through
   * the road on every landing and bury its nose on every stop.
   */
  sprung: Joint;
  /**
   * Traverses. Local yaw, relative to the hull.
   *
   * **On a vehicle with no main gun this joint never moves**, and that is a
   * consequence rather than a special case: `Vehicle` keeps `turretYaw` equal
   * to the hull's own yaw on a gunless hull, so the difference written here is
   * always zero and the machine gun bolted above it is left riding a fixed
   * ring on the body. See `Vehicle.armed`.
   */
  turret: Joint;
  /**
   * Elevates. Local pitch, relative to the turret — and **null on a vehicle
   * that has no main gun**, which is the one place in the rig where a kind is
   * visible at all.
   *
   * Nullable rather than a dummy joint, because a dummy is a thing the next
   * reader has to discover is never used: every caller of `gunDirToRef`,
   * `muzzleToRef` and `fireGun` is already behind `Vehicle.armed`, and the
   * type is what says so.
   */
  gun: Joint | null;
  /** The barrel's tip: where a shell leaves and where its flash is lit. Null with `gun`. */
  muzzle: Joint | null;
  /**
   * The commander's gun on its ring: the mount TRAVERSES (local yaw, relative
   * to the turret it is bolted to) and the gun ELEVATES on it.
   *
   * **The turret is the parent and the angle held is a WORLD one anyway**,
   * which is the whole of what makes the second seat a second seat: `Vehicle`
   * holds `mgYaw` in the world exactly as it holds `turretYaw`, and writes the
   * DIFFERENCE here — so a turret traversing under a gunner who is not
   * touching anything leaves his gun laid where he laid it.
   */
  mgMount: Joint;
  mgGun: Joint;
  /** Where a machine-gun round leaves, and where its flash is lit. */
  mgMuzzle: Joint;
  /**
   * Where the GUNNER's eye goes when he puts the sight up: the optic head this
   * model already draws, at its outer face.
   *
   * **On `mgGun` and not on `mgMount`, which is what makes the picture a sight
   * picture.** Hung off the mount it would not elevate with the weapon, so the
   * barrel would swing up through the frame as the gun came up and the
   * parallax between the eye and the bore would change with every degree of
   * elevation. On the gun the two are PARALLEL at every lay: the barrel keeps
   * one place in the picture and the offset means the same thing at every
   * angle.
   *
   * It is a fact about the DRAWING and every one of the three is measured
   * against its own geometry — what a sight picture IS lives in
   * `CONFIG.vehicles.sight`, one block for the fleet. Two things bound it and
   * both have already cost a re-measurement somewhere in this tree: it must
   * clear the near plane (`CONFIG.camera` 0.05) against every part of its own
   * vehicle through the whole of `mg.pitchMin`..`pitchMax`, and on a hull whose
   * gun looks steeply DOWN it must still be over the pad with the machine
   * sitting on it — the same ground the muzzle is measured against.
   */
  mgSight: Joint;
  /** The masts, longest first — the order `rate` is measured against. May be empty. */
  antennae: readonly Whip[];
  /**
   * Every segment drawn, in its kit's order, with the joint it hangs off.
   * See `HullSegment`. No mesh is made of any of it: our renderer draws the
   * hull as an instance of its `kit`.
   */
  segments: readonly HullSegment[];
  /** What every segment LOOKS like: its kind's drawing in its side's colours, shared by every hull of both. */
  kit: HullKit;
  /**
   * Whether the hull is drawn at all — the one switch, which the view follows
   * `Vehicle.present` with (`setHullRigEnabled`) and the drawing reads.
   */
  enabled: boolean;
  /**
   * Whether it is drawn in the CHARRED paint (`paint`) rather than its
   * livery: one colour for every segment, the drawing's to substitute.
   */
  charred: boolean;
  /**
   * The running gear, given how far each side has covered in metres, how hard
   * the stick is over (-1..1), and how far the ROTOR has turned in radians.
   *
   * **The steer is the third argument because a truck's front wheels turn and
   * a tank's do not**, and the tank ignores it for a reason rather than by
   * omission: its steer is ALREADY in the first two figures, as the difference
   * between them.
   *
   * **The rotor is the fourth for that reason one step further out.** A tank's
   * and a truck's powerplant drives the running gear, so how hard it is working
   * is already in the first two figures — where a helicopter's rotor turns
   * whether the machine is going anywhere or not, and is the only part of it
   * that moves while it sits on its pad. So each kind ignores what its own
   * drawing has no use for, and all four are figures `Vehicle` already holds.
   * A nullable second closure was the alternative and was refused: `gun`/
   * `muzzle` are called out above as "the one place in the rig where a kind is
   * visible at all", and a second nullable would turn a stated exception into a
   * pattern — worse, a `setRotor?` would DESCRIBE running gear, which is the
   * one thing this interface exists not to do.
   *
   * Nothing here may be read back — a side that has run further than the hull
   * has moved is a track slipping against a wall, not a faster vehicle.
   */
  setRun(left: number, right: number, steer: number, rotor: number): void;
  /**
   * Back to the pose and the paint a fresh hull arrives in. What a hull goes
   * through on the respawn timer, and the whole reason a destroyed vehicle is
   * repainted rather than replaced.
   */
  reset(): void;
  /** Charred, or back in its livery. */
  paint(wrecked: boolean): void;
}

/**
 * Bends one whip: the bow the spring is holding, and the lagged angle the tip
 * has actually reached.
 *
 * The two links are given the bend the way a cantilever takes one. `base` gets
 * the share nearest the root, where a real mast's curvature is greatest, and
 * the tip link is handed **what is left over** — `tip` minus what the base has
 * already contributed, because these are nested joints and a child's rotation is
 * relative to its parent's. That subtraction is the whole trick: `Vehicle` hands
 * in a tip angle that LAGS the base's, so while the whip is moving the leftover
 * is negative and the upper link bends back against the lower one into an S,
 * and when it settles the two agree and it reads as one smooth bow.
 *
 * Both angles are small and a joint composes its euler rotation in YXZ, as
 * Babylon's node did, so the two axes cross-couple slightly at the extremes.
 * That is a picture on a picture: nothing aims, walks or is picked against a
 * mast.
 */
export function setAntennaBend(
  w: Whip,
  share: number,
  bendX: number,
  bendZ: number,
  tipX: number,
  tipZ: number,
): void {
  const baseX = bendX * share;
  const baseZ = bendZ * share;
  w.base.rotation.x = baseX;
  w.base.rotation.z = baseZ;
  w.tip.rotation.x = tipX - baseX;
  w.tip.rotation.z = tipZ - baseZ;
}

/**
 * Every number a model states about one of its masts. Where it stands, how
 * long it is and how thick are drawing decisions, so they are the model's; how
 * a whip is BUILT out of them is the same on every hull and lives in `whip`.
 */
export interface WhipDrawing {
  /** The joints are `name` and `name-tip`, the segments `name-lo` and `name-hi`. */
  name: string;
  /** What the foot is bolted to — a turret, or the sprung body. */
  parent: Joint;
  /**
   * The pivot, in `parent`'s frame. Put it INSIDE the spring foot the model
   * draws, so the pivot is inside the foot at every bend the springs can reach.
   */
  foot: readonly [number, number, number];
  length: number;
  /** The model's LONGEST mast, which `Whip.rate` is measured against. */
  longest: number;
  /** See `Whip.phase`. */
  phase: number;
  color: string;
  /** Diameters at the foot, at the joint between the two links, and at the top. */
  taper: readonly [number, number, number];
  /** The ball the mast ends in, `[diameter, height]`. Absent for a bare tip. */
  cap?: readonly [number, number];
}

/**
 * Builds one whip: two joints in `tree`, one link drawn on each.
 *
 * Each link is drawn from its own joint's origin UP, and each tapers into the
 * next: a whip is thinner at the top, and the taper is what stops two straight
 * rods reading as one straight rod with a joint in it. A `cap` is the ball a
 * real whip ends in, so it is not an eye-poker.
 *
 * A cantilever's natural frequency goes as 1/L^2, so a short mast is stiffer
 * than the long one by the square of the length ratio and nothing about it is
 * tuned separately — see `Whip.rate`.
 */
export function whip(
  tree: JointTree,
  segment: Segments["segment"],
  d: WhipDrawing,
): Whip {
  const half = d.length / 2;
  const [foot, joint, top] = d.taper;
  const base = tree.add(d.name, d.parent);
  base.position.set(d.foot[0], d.foot[1], d.foot[2]);
  const tip = tree.add(`${d.name}-tip`, base);
  tip.position.set(0, half, 0);
  segment(`${d.name}-lo`, base, [], [
    [foot, half, 0, half / 2, 0, d.color, "y", joint],
  ]);
  const upper: Cyl[] = [[joint, half, 0, half / 2, 0, d.color, "y", top]];
  if (d.cap) upper.push([d.cap[0], d.cap[1], 0, half, 0, d.color, "y"]);
  segment(`${d.name}-hi`, tip, [], upper);
  return { base, tip, rate: (d.longest / d.length) ** 2, phase: d.phase };
}

/**
 * Puts a rig back to how it was built — every joint at rest, the running gear
 * back at the start of its run, the masts straight and the livery back on. What
 * `VehicleRig.reset` is on every kind, given the kind's own spec for the one
 * number it needs (how the masts share a bend).
 *
 * `gun` is the only joint a kind may lack, which is why it is the only one
 * written through `?.`.
 */
export function resetRigPose(rig: VehicleRig, spec: VehicleSpec): void {
  rig.hull.rotation.set(0, 0, 0);
  rig.sprung.position.y = 0;
  rig.sprung.rotation.set(0, 0, 0);
  rig.turret.rotation.set(0, 0, 0);
  rig.gun?.rotation.set(0, 0, 0);
  rig.mgMount.rotation.set(0, 0, 0);
  rig.mgGun.rotation.set(0, 0, 0);
  rig.setRun(0, 0, 0, 0);
  const share = spec.antenna.baseShare;
  for (const w of rig.antennae) setAntennaBend(w, share, 0, 0, 0, 0);
  paintRig(rig, false);
}

/**
 * Charred, or back in its livery: one flag the drawing reads
 * (`BABYLON_EXIT.md` X4.2b), which substitutes `CHARRED`'s slot for every
 * segment's own — what swapping every mesh's material for the charred one
 * did while Babylon drew the hull. What `VehicleRig.paint` is on every kind.
 */
export function paintRig(rig: VehicleRig, wrecked: boolean): void {
  rig.charred = wrecked;
}

/**
 * A hull's joint tree, begun: the collider box's frame (`VehicleRig.body`)
 * and the model's root under it, named `root` — the two joints every model's
 * own hang off, made first so the tree is parents first by construction.
 */
export function rigTree(root: string): { tree: JointTree; body: Joint; root: Joint } {
  const tree = new JointTree();
  const body = tree.add("hull-body", null);
  return { tree, body, root: tree.add(root, body) };
}

/**
 * The list a model hangs its segments into and the one function that turns
 * parts into them, handed back together so a builder holds one thing, and the
 * kit they are drawn as.
 *
 * Every model calls `segment` and none may make a segment any other way: this
 * is where the merge, the kit's bookkeeping and the joint each segment hangs
 * off are kept in step, and a segment made past it is one the drawing has no
 * geometry for.
 */
export interface Segments {
  segments: HullSegment[];
  /**
   * Merges a list of parts into one segment and hangs it off `parent`, handing
   * it back, or null for a list with nothing in it. While this build is making
   * its model's drawing (the first of it) the parts are made; after that the
   * segment is hung as it is, and no part is made. Any number of the model's
   * colours may be in it: a segment is a DRAW, and a colour is not.
   */
  segment(
    name: string,
    parent: Joint,
    boxes: Box[],
    cyls?: Cyl[],
    shapes?: readonly Shape[],
  ): HullSegment | null;
  /**
   * The kit this build drew from — or made, its MEASURE taken off `tree` at rest
   * in `root`'s frame (`HullMeasure`). Called once, after the model has hung
   * every segment and before anything poses a joint; a build that made a
   * different number of segment calls than the first did throws, and so does a
   * first build whose `detail` names a call the model never made, or a call that
   * made no segment (it hung no part) — each with its own message.
   *
   * `soil` is how many metres the map's dirt climbs this model, where it is not
   * `CONFIG.graphics.paintwork.hull.soil`: that is a vehicle's that drives through
   * it, and one that only stands in it is clean above its belly.
   */
  kit(tree: JointTree, root: Joint, soil?: number): HullKit;
}

/** What a model looks like, whoever it belongs to: `HullKit` without its colours. */
interface HullDrawing {
  readonly segments: readonly HullKitSegment[];
  /** Whether each `segment` call made one. */
  readonly calls: readonly boolean[];
  readonly measure: HullMeasure;
  /** The colours it was made in, which a part names its own by. */
  readonly paints: readonly HullPaint[];
}

/**
 * Every drawing made, by its model, and every kit, by `HullKit.key`: the same
 * objects for the life of the page. A drawing is module constants, so nothing
 * can make two builds of one model differ.
 */
const drawings = new Map<string, HullDrawing>();
const kits = new Map<string, HullKit>();

/**
 * A model's `Segments`, for a rig of `model` (the kind's model name) in `view`'s
 * colours, `paints`: making its drawing if no rig of the model has, and hanging
 * the one made otherwise. `detail` is the model's DETAIL list — the names of the
 * `segment` calls that drop at range (`HullKitSegment.detail`), data on the
 * model rather than a branch on its kind.
 *
 * A part names its colour by hex, so two of a model's colours that are one hex
 * are one colour, and must be in the other view too.
 */
export function segmentOf(model: string, view: number, detail: readonly string[], paints: HullPaints): Segments {
  const key = `${model}|${view}`;
  const existing = drawings.get(model) ?? null;
  const coats = Object.values(paints).map((p): HullPaint => (typeof p === "string" ? { hex: p } : p));
  if (coats.length >= 1 << HULL_KIND_SHIFT) throw new Error(`[hull] ${key}: ${coats.length} colours, past what a vertex's word counts`);
  const slots = new Map<string, number>();
  coats.forEach((p, i) => {
    const same = slots.get(p.hex);
    if (same === undefined) slots.set(p.hex, i);
    else if (coats[same].kind !== p.kind || coats[same].worn !== p.worn) {
      throw new Error(`[hull] ${key}: ${p.hex} is two different surfaces, which a part naming it by its hex cannot tell apart`);
    }
    existing?.paints.forEach((q, j) => {
      if (j < i && q.hex === existing.paints[i].hex && coats[j].hex !== p.hex) {
        throw new Error(`[hull] ${key}: two colours the other view has as one`);
      }
    });
  });
  const built: HullKitSegment[] = [];
  const calls: boolean[] = [];
  const segments: HullSegment[] = [];
  /** Every call's name, made a segment or not: what `detail` is checked against. */
  const called = new Set<string>();
  let call = 0;
  const segment: Segments["segment"] = (name, parent, boxes, cyls = [], shapes = []) => {
    if (existing) {
      const made = existing.calls[call++];
      if (made === undefined) throw new Error(`[hull] ${key}: a build made more segment calls than its model's first`);
      if (!made) return null;
      const drawn = existing.segments[segments.length];
      if (drawn.name !== name) throw new Error(`[hull] ${key}: segment "${name}" where the model has "${drawn.name}"`);
    } else {
      called.add(name);
      const parts: Part[] = [];
      const add = (part: Part, color: string, drive?: HullDrive): void => {
        const slot = slots.get(color);
        if (slot === undefined) throw new Error(`[hull] ${key}: "${part.name}" is painted ${color}, which is none of its model's colours`);
        dress(part, slot, coats[slot], drive);
        parts.push(part);
      };
      boxes.forEach(([w, h, d, x, y, z, color, rotX = 0, rotY = 0], i) => {
        const p = new Part(`${name}${i}`, createBox({ width: w, height: h, depth: d }));
        p.position.set(x, y, z);
        p.rotation.x = rotX;
        p.rotation.y = rotY;
        add(p, color);
      });
      cyls.forEach(([dia, len, x, y, z, color, axis, diaTop = dia], i) => {
        // Facet count by SIZE, so a hub cap is not paying for a road wheel's
        // silhouette. The cel shader flat-shades from screen-space derivatives,
        // so what a facet costs is an edge the light bands break on — and at
        // 20 cm there is no such edge to see.
        const p = new Part(
          `${name}c${i}`,
          createCylinder({
            height: len,
            diameterTop: diaTop,
            diameterBottom: dia,
            tessellation: dia >= 0.5 ? 12 : 8,
          }),
        );
        // A cylinder is built along +Y; these two put it along the axis asked
        // for. Same convention as `weaponKit`'s tube/pin.
        if (axis === "x") p.rotation.z = Math.PI / 2;
        else if (axis === "z") p.rotation.x = Math.PI / 2;
        p.position.set(x, y, z);
        add(p, color);
      });
      for (const [part, color, drive] of shapes) {
        add(typeof part === "function" ? part() : part, color, typeof drive === "function" ? drive() : drive);
      }
      calls.push(parts.length > 0);
      if (parts.length === 0) return null;
      built.push(kitSegment(name, mergeParts(parts), detail.includes(name)));
    }
    const hung: HullSegment = { joint: parent, run: 0 };
    segments.push(hung);
    return hung;
  };
  const kit = (tree: JointTree, root: Joint, soil: number = CONFIG.graphics.paintwork.hull.soil): HullKit => {
    const had = kits.get(key);
    if (existing && call !== existing.calls.length) throw new Error(`[hull] ${key}: a build made fewer segment calls than its model's first`);
    if (had) return had;
    let drawing = existing;
    if (!drawing) {
      // Two faults, told apart: a name no `segment` call carries (a misspelling,
      // or a call renamed under the list), and a named call that hung no part
      // and so made no segment to drop.
      for (const name of detail) {
        if (!called.has(name)) throw new Error(`[hull] ${key}: its detail names "${name}", but no segment call of the model has that name`);
        if (!built.some((seg) => seg.name === name)) throw new Error(`[hull] ${key}: its detail names "${name}", a segment call that made no segment (it hung no part)`);
      }
      drawing = { segments: built, calls, measure: restMeasure(built, segments, tree, root, soil), paints: coats };
      drawings.set(model, drawing);
    }
    const made: HullKit = { key, segments: drawing.segments, paints: coats.map((p) => p.hex), measure: drawing.measure };
    kits.set(key, made);
    return made;
  };
  return { segments, segment, kit };
}

/**
 * Gives a part's vertices what the hulls' program reads off them
 * (`HullKitSegment`): their word, how far each is from a worn edge, and what
 * drives them. How far a still one stands in the dirt is `restMeasure`'s to say,
 * since only the whole hull knows how high it is.
 */
function dress(part: Part, slot: number, coat: HullPaint, drive: HullDrive | undefined): void {
  const belt = drive && "belt" in drive ? drive.belt : null;
  const wheel = drive && "wheel" in drive ? drive.wheel : null;
  const g = part.geometry;
  const worn = coat.worn && !belt ? wornEdges(g.positions, g.normals, null, g.indices) : null;
  const { positions, normals, indices } = worn ?? g;
  const n = positions.length / 3;
  const driven = belt ? HULL_BELT : wheel ? HULL_WHEEL : 0;
  const word = slot + (surfaceIndex(coat.kind ?? "none") << HULL_KIND_SHIFT) + (driven << HULL_DRIVE_SHIFT);
  const uvs = worn?.uvs ?? new Float32Array(n * 2).fill(FAR);
  const uvs2 = new Float32Array(n * 2);
  const colors = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    uvs2[v * 2] = word;
    uvs2[v * 2 + 1] = worn ? worn.third[v] : FAR;
    // Never in the dirt, until the whole hull is asked.
    colors[v * 4 + 2] = -1;
    colors[v * 4 + 3] = 1;
    if (belt) {
      for (let k = 0; k < 3; k++) colors[v * 4 + k] = belt.step[v * 3 + k];
      uvs[v * 2] = belt.marks[v * 2];
      uvs[v * 2 + 1] = belt.marks[v * 2 + 1];
    } else if (wheel) {
      colors[v * 4] = wheel.y;
      colors[v * 4 + 1] = wheel.z;
      colors[v * 4 + 2] = wheel.turn;
    }
  }
  part.geometry = new GeometryBuffer({ positions, normals, uvs, uvs2, colors, indices });
}

/**
 * A kit segment of `geometry`, with its bounding sphere in its own frame: the
 * extent of its positions (`extractMinAndMax`), then
 * `BoundingSphere.reConstruct`'s centre and radius.
 */
function kitSegment(name: string, geometry: GeometryBuffer, detail: boolean): HullKitSegment {
  const p = geometry.positions;
  const min = new Vector3(Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE);
  const max = new Vector3(-Number.MAX_VALUE, -Number.MAX_VALUE, -Number.MAX_VALUE);
  for (let i = 0; i < p.length; i += 3) {
    min.minimizeInPlaceFromFloats(p[i], p[i + 1], p[i + 2]);
    max.maximizeInPlaceFromFloats(p[i], p[i + 1], p[i + 2]);
  }
  const radius = Vector3.Distance(min, max) * 0.5;
  const centre = max.addToRef(min, new Vector3()).scaleInPlace(0.5);
  return { name, geometry, centre, radius, detail };
}

/**
 * A drawing's MEASURE (`HullMeasure`), off the build that made it: `tree`
 * composed at rest, every vertex of every segment carried through its joint's
 * world into `root`'s frame, and the sphere of their extent — the midpoint and
 * half the diagonal, as `kitSegment` takes a segment's.
 *
 * And, since this is the one place a vertex's height over the ground is known,
 * how far each still one stands in the map's DIRT: 1 at the bottom of the running
 * gear, 0 at `soil` metres and under it above, the
 * line a wall's footing has (`world/vertexShading.ts`). Once a model, at its
 * build; never on a frame.
 */
function restMeasure(
  kit: readonly HullKitSegment[],
  segments: readonly HullSegment[],
  tree: JointTree,
  root: Joint,
  soil: number,
): HullMeasure {
  tree.compute();
  const toRoot = root.world.invertToRef(new Matrix());
  const m = new Matrix();
  const v = new Vector3();
  const min = new Vector3(Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE);
  const max = new Vector3(-Number.MAX_VALUE, -Number.MAX_VALUE, -Number.MAX_VALUE);
  for (let s = 0; s < kit.length; s++) {
    segments[s].joint.world.multiplyToRef(toRoot, m);
    const { positions: p, colors, uvs2 } = kit[s].geometry;
    for (let i = 0; i < p.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(p[i], p[i + 1], p[i + 2], m, v);
      min.minimizeInPlace(v);
      max.maximizeInPlace(v);
      const word = uvs2![(i / 3) * 2];
      if (word >= 1 << HULL_KIND_SHIFT && word < 1 << HULL_DRIVE_SHIFT) colors![(i / 3) * 4 + 2] = 1 - v.y / soil;
    }
  }
  const centre = max.addToRef(min, new Vector3()).scaleInPlace(0.5);
  return { centre, radius: Vector3.Distance(min, max) * 0.5 };
}

/**
 * Every hull kit's colours as one palette, end to end: what the hulls' material
 * holds (`CelMaterialFactory.hullCelRecipe`), where in it each kit's begin
 * (`bases`, 1-based as every slot is), and the charred paint's slot.
 */
export function hullPalette(all: readonly HullKit[]): {
  readonly colors: readonly string[];
  readonly bases: readonly number[];
  readonly charred: number;
} {
  const colors: string[] = [];
  const bases = all.map((kit) => {
    const base = colors.length + 1;
    colors.push(...kit.paints);
    return base;
  });
  colors.push(CHARRED);
  return { colors, bases, charred: colors.length };
}

/**
 * A question asked of a world sphere this frame: whether the size gate keeps
 * a segment (`WorldCulling.keepsSphere`), or whether a hull's MEASURE keeps
 * its full set (`WorldCulling.keepsDetail`).
 */
export type SphereGate = (x: number, y: number, z: number, radius: number) => boolean;

// Scratch for `writeHullDrawing` and `measureHull`.
const _centre = new Vector3();
const _scale = new Vector3();
const _measure = { x: 0, y: 0, z: 0, radius: 0 };

/**
 * A hull's whole-hull MEASURE in the world, this frame: its kit's
 * `HullMeasure` centre carried by the root joint's world, and its radius
 * scaled by that matrix's own scale (the length of its x axis; a hull's
 * joints scale nothing, so it is 1 to a rounding). **Deliberately NOT
 * `BoundingSphere._update`'s radius**, which a segment's sphere copies for
 * the order Babylon's queue sorted by: that scales by the largest component
 * of (1, 1, 1) carried through the matrix, so a matrix that only TURNS
 * inflates it by up to the square root of two with the hull's heading — a
 * swap that came 41% further out as a tank turned would be a swap decided
 * by its yaw. The root's world must be current — composed this frame —
 * which `composeHull` sees to; a script reading it owes a compose first.
 */
export function measureHull(rig: VehicleRig, out: { x: number; y: number; z: number; radius: number }): void {
  const w = rig.root.world;
  Vector3.TransformCoordinatesToRef(rig.kit.measure.centre, w, _centre);
  const m = w.m;
  out.x = _centre.x;
  out.y = _centre.y;
  out.z = _centre.z;
  out.radius = Math.hypot(m[0], m[1], m[2]) * rig.kit.measure.radius;
}

/**
 * Composes the rig's joints, FRESH, and writes its whole-hull MEASURE in
 * the world this frame into `measure` (`measureHull`) — the one compose a
 * present hull gets a frame (`Game.fadeHulls`, `BABYLON_EXIT.md` X4.2d, in
 * the cull span since its post-commit review),
 * after every write to its joints and before anything reads them: the
 * measure is what the draw distance's FADE is asked of
 * (`WorldCulling.hullFade`), and `writeHullDrawing` writes the drawing off
 * the same composed joints after it. Allocates nothing.
 */
export function composeHull(rig: VehicleRig, measure: { x: number; y: number; z: number; radius: number }): void {
  rig.tree.compute();
  measureHull(rig, measure);
}

/**
 * Writes the rig's DRAWING into `out` from `at`, off joints `composeHull`
 * composed THIS frame: each segment's world matrix, its joint's, sixteen floats
 * in its kit's order, with how far its driven parts have run in the fourth, which
 * is 0 in a matrix (`render/hullProgram.ts` takes it back out); and that
 * segment's world bounding sphere into `spheres` from `spheresAt`, four doubles a
 * segment (centre, radius): `BoundingSphere._update`, operation for operation.
 * `stride` segments are written; past the kit's own (a kind with fewer segments
 * than the drawing's widest), for a segment `keeps` drops — the size gate — and
 * for a DETAIL segment (`HullKitSegment.detail`) of a hull whose whole MEASURE
 * `full` refuses this frame (`measureHull`, the detail tier), sixteen zeros and a
 * NaN sphere, which nothing draws. The tier is ON TOP of the size gate: a detail
 * segment of a hull drawn in full is still gated as any segment is, and no
 * segment but a detail one ever leaves by the tier.
 *
 * **Called once a frame for every present hull that is drawn, after its
 * `composeHull` and before the render** (`Game.drawHulls`, inside the render
 * span; the compose `Game.fadeHulls`', earlier in the frame) — a hull its draw
 * distance has faded out entirely is composed and not written. The rig's switch
 * is the caller's to have asked. Allocates nothing.
 */
export function writeHullDrawing(
  rig: VehicleRig,
  out: Float32Array,
  at: number,
  stride: number,
  keeps: SphereGate,
  full: SphereGate,
  spheres: Float64Array,
  spheresAt: number,
): void {
  measureHull(rig, _measure);
  const whole = full(_measure.x, _measure.y, _measure.z, _measure.radius);
  const segments = rig.segments;
  const kit = rig.kit.segments;
  for (let s = 0; s < stride; s++) {
    const o = at + s * 16;
    const c = spheresAt + s * 4;
    if (s < segments.length && (whole || !kit[s].detail)) {
      const world = segments[s].joint.world;
      const drawing = kit[s];
      Vector3.TransformCoordinatesToRef(drawing.centre, world, _centre);
      Vector3.TransformNormalFromFloatsToRef(1.0, 1.0, 1.0, world, _scale);
      const radius = Math.max(Math.abs(_scale.x), Math.abs(_scale.y), Math.abs(_scale.z)) * drawing.radius;
      if (keeps(_centre.x, _centre.y, _centre.z, radius)) {
        out.set(world.m, o);
        out[o + 3] = segments[s].run;
        spheres[c] = _centre.x;
        spheres[c + 1] = _centre.y;
        spheres[c + 2] = _centre.z;
        spheres[c + 3] = radius;
        continue;
      }
    }
    out.fill(0, o, o + 16);
    spheres[c] = spheres[c + 1] = spheres[c + 2] = spheres[c + 3] = Number.NaN;
  }
}

/**
 * The whole hull on or off — the rig's one switch (`VehicleRig.enabled`),
 * which every mesh's own flag was until `BABYLON_EXIT.md` X4.2b. Nothing on a
 * hull is switched separately, so the rig has the one switch.
 */
export function setHullRigEnabled(rig: VehicleRig, on: boolean): void {
  rig.enabled = on;
}
