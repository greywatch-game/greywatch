/**
 * RpgModel.ts — What the rocket launcher looks like, at both ends of a shot: an
 * RPG-7 with its PGO-7 sight and a PG-7V rocket in the bore, measured off
 * photographs, and the rocket that leaves it.
 * Returns `WeaponParts` exactly as the six guns do, so `ViewModel` carries it
 * with nothing re-tuned, plus `rocketParts` for the body `AntiTankSystem`
 * flies and `AntiTankFx` draws.
 * Invariants: the launcher is assembled at the origin with the root at
 * identity and merged before it is moved — `weaponKit.ts` owns that contract
 * and the primitives. The rocket is DRESSING: no `solid` flag, no `WorldBox`,
 * not pickable, exactly as a grenade is. Both are built as `Part`s on
 * `src/geometry/` buffers: the launcher's become SEGMENTS our renderer draws
 * (`WeaponBuild.merge` and `lit`), and the rocket's head, merged tail and flame
 * the KIT our renderer draws every rocket in flight as an instance of
 * (`entities/pieces.ts`) — neither is a mesh.
 *
 * Two builders in one file for the reason `GrenadeModel` is one file: what a
 * rocket looks like and what threw it are the same object seen twice, and the
 * warhead standing in the tube has to be the warhead that flies out of it.
 * The launcher's is at weapon scale (1.4 units per metre, the kit's) and the
 * rocket's is at WORLD scale, which is the one thing that must not be copied
 * between them.
 *
 * It is the second weapon in the game with no rail — `WeaponSights`' `fixed`
 * shape, the sidearm's case — and its sight stands to the LEFT of the bore and
 * above it, which is what an RPG's optic actually does and what puts the tube
 * down the right-hand side of an aimed picture instead of through the middle of
 * it. `applyFit` cancels the whole offset, so the reticle is still the point of
 * impact: the derivation never cared which way the sight sat, only where its
 * centre is.
 * Never: a height or a length authored by eye. The photographs are scaled off
 * the launcher's 950 mm and the rocket's 85 mm (`docs/weapons.md`, "The rocket
 * launcher").
 */
import { Vector3 } from "../math";
import { CONFIG } from "../config";
import { createBox, createCylinder } from "../geometry/primitives";
import { type CelMaterialFactory } from "../shaders/CelShader";
import { bakePartTransform, mergeParts, Part } from "../world/parts";
import { loft, type ProfilePoint } from "./facet";
import { eyeDistance, PRISM_CONE } from "./optics";
import {
  onPistolGrip,
  onForegrip,
  BODY,
  RUBBER,
  WeaponBuild,
  type SightAssembly,
  type WeaponParts,
} from "./weaponKit";
import type { PiecePart } from "./pieces";
import type { Joint } from "./rigJoints";
import type { ViewTree } from "./viewTree";

/** The bands, the folded irons, the hammer, the rail: a shade up from the tube. */
const STEEL = "#363a42";
/** The trigger group's cast alloy, and the plate between a grip's two cheeks. */
const ALLOY = "#6b6f72";
/** The lacquered guard round the chamber and the grips' cheeks, and what is cut into either. */
const WOOD = "#542a19";
const WOOD_CUT = "#2a140c";
/** What is sunk right in: the bore, the bell's throat, the heads of the screws. */
const SUNK = "#0c0d10";
/** The sight's housing. */
const OPTIC = "#23282a";
/** The rocket: its warhead's paint, its motor's, and the bare bands between. */
const ROCKET_HEAD = "#434a30";
const ROCKET_MOTOR = "#4d522f";
const ROCKET_BAND = "#8a8f92";

/** Outside of the launch tube, 43 mm of it round a 40 mm bore, as radii. */
const TUBE_R = 0.0301;
const BORE_R = 0.0283;

/**
 * The launcher's two ends: 950 mm between them, most of it behind the grips and
 * so behind the shoulder. In the hip pose none of that is in frame, and a
 * launcher cut short there is short on the kit screen.
 */
const TUBE_REAR = -0.55;
const TUBE_FRONT = 0.78;

/** Where the chamber steps down to the tube, and the floor the empty bore is seen to. */
const CHAMBER_FRONT = 0.4525;
const BORE_FLOOR = 0.461;

/**
 * Where the loaded round turns about — the swell of the warhead, which is both
 * where the round balances and where a hand actually holds one. See the
 * `setPivotPoint` call in `buildRpg` for why it has to be said at all.
 */
const ROUND_PIVOT_Z = 0.95;

/**
 * **The origin is at the SHOULDER, not at the middle of the weapon**, and that
 * is the one thing about this model that is a framing decision rather than a
 * shape.
 *
 * Every other weapon in the kit is built around its receiver, because a
 * receiver is roughly where a rifle balances and the hip pose puts the origin
 * a comfortable distance from the eye. A launcher is fired off the SHOULDER,
 * so its balance point is behind the shooter's head — built the same way, the
 * tube's back end is half a metre from the lens filling a third of the frame,
 * and the warhead, which is the whole silhouette, is off the right edge. Built
 * from the shoulder the tube recedes exactly as a rifle's barrel does.
 *
 * **The other half of that decision is `equipment.rpg.carry.hipZ`, and one
 * without the other is the bug it was**: the origin being the shoulder only
 * pays if the carry then puts it where a shoulder is, with the tube behind it
 * BEHIND the lens. Left at the shared stand-off the weapon pivots half a
 * metre in front of the chest and every part of it is in frame at once — a
 * plank held level in two hands rather than a tube being shouldered.
 */

/**
 * The optic's line of sight, weapon-local: over the left of the chamber, on a
 * bracket clear of the folded irons. High enough that the whole picture passes
 * over the warhead, which is the widest thing in front of it.
 */
const SIGHT_X = -0.075;
const SIGHT_Y = 0.12;
const SIGHT_Z = 0.38;

/**
 * The optic is HOLLOW from end to end and every bore in it is solved rather
 * than authored — `optics.ts` gives the prism the same construction, for the
 * same reason and off the same two numbers.
 *
 * An optic is only ever looked THROUGH, so the one thing it owes is a clear
 * bore around the cone from the eye, which sits on this axis at
 * `SIGHT_Z - eyeDistance("prism")`. So each length of housing is cut to the
 * bore its own FAR rim needs, and nothing hung under it may stand higher than
 * that bore's floor.
 *
 * `PRISM_CONE` is borrowed exactly as `CONFIG.sights.prism` is: this weapon
 * looks through the prism's eye relief at the prism's magnification, so
 * anything but the prism's cone would be a different picture through the same
 * glass. What is NOT borrowed is where the eye reference sits — the prism puts
 * it on its ocular rim, and this one keeps it at the body's centre, which is
 * what holds the housing to the real sight's girth: the cone spreads with
 * distance from the eye, so a sight carried further out in front of it needs a
 * wider bore for the same view.
 */
const OPTIC_SIDES = 24;
/** The clear radius at `dz` from the sight centre, on the flats of a bore that many sides round. */
const opticBore = (dz: number): number =>
  (PRISM_CONE * (eyeDistance("prism") + dz) + 0.0002) / Math.cos(Math.PI / OPTIC_SIDES);
/** The housing's back and front faces, and the front of the hood. */
const HOUSING_REAR = -0.018;
const HOUSING_FRONT = 0.052;
const HOOD_FRONT = 0.074;

/** The middle of the trigger's face, where the firing finger's pad lies. */
const TRIGGER = new Vector3(0, -0.0762, 0.5645);
/** The middle of the front grip, and where the firing palm lies: high on the back of it, under the tang. */
const GRIP_Z = 0.517;
const PALM_Y = -0.124;
const PALM_Z = 0.505;
/** Where the rear grip hangs from, and the middle of it. */
const REAR_GRIP_Y = -0.044;
const REAR_GRIP_Z = 0.3;
/** The firing hand, which a reload turns the weapon about, and each arm's elbow, in weapon-local units. */
const GRIP_HAND = new Vector3(0.015, -0.14, 0.51);
const GRIP_ELBOW = new Vector3(0.26, -0.55, 0.17);
const SUPPORT_ELBOW = new Vector3(-0.28, -0.5, 0.17);

/** An `n`-sided ring of radius `r` about (`x`, `y`), a flat at the top. */
const round = (x: number, y: number, r: number, n: number): ProfilePoint[] =>
  Array.from({ length: n }, (_, i): ProfilePoint => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    return [x + Math.sin(a) * r, y + Math.cos(a) * r];
  });

/** A profile stood off from itself about (`z`, `y`) by a share of its size. */
const swell = (profile: readonly ProfilePoint[], z: number, y: number, by: number): ProfilePoint[] =>
  profile.map(([pz, py]): ProfilePoint => [z + (pz - z) * by, y + (py - y) * by]);

/**
 * Builds an RPG-7. Local +z is the bore and the bore is at y = 0, the frame
 * every other weapon here is built in.
 *
 * What says RPG-7 is the ORDER of it: a thin tube with the trigger under it, a
 * fat chamber behind that with a second, plain grip, a wooden guard swelling
 * over the chamber's back and narrowing to the neck, and a bell with a flat
 * plate on the end of it. **The trigger is on the FRONT grip**, so the firing
 * hand is the further one and the other holds the grip behind it, under the
 * eye.
 *
 * The loaded ROUND is a joint of its own so the load gesture can take it out of
 * the tube and slide a fresh one back in, and the tube it goes into is really
 * hollow, since the gesture is spent looking at its empty mouth.
 */
export function buildRpg(
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
): WeaponParts {
  const root = view.joint(`${prefix}_rpg`, parent);
  const b = new WeaponBuild(mats, prefix, view, root);
  b.paint("steel", STEEL);
  b.paint("alloy", ALLOY);
  b.paint("wood", WOOD, false, "polymer");
  b.paint("woodCut", WOOD_CUT, false, "none");
  b.paint("sunk", SUNK, false, "none");
  b.paint("optic", OPTIC);
  b.paint("rocketHead", ROCKET_HEAD, false, "polymer");
  b.paint("rocketMotor", ROCKET_MOTOR, false, "polymer");
  b.paint("rocketBand", ROCKET_BAND);

  /** Something TURNED on the bore: `[z, radius]` from the back to the front. */
  const turned = (name: string, color: string, rows: readonly (readonly [z: number, r: number])[], n = 20) =>
    b.upright(
      name,
      color,
      rows.map(([z, r]) => ({ y: z, w: r * 2, d: r * 2, n })),
      b.pivot(`${name}Lathe`, 0, 0, 0, Math.PI / 2),
    );
  /** A section across the weapon, `[x, y]`, run along the bore from `z0` to `z1`. */
  const run = (
    name: string,
    color: string,
    section: readonly ProfilePoint[],
    z0: number,
    z1: number,
    bevel = 0,
    holes: readonly (readonly ProfilePoint[])[] = [],
  ) => {
    const across = b.pivot(`${name}Run`, 0, 0, (z0 + z1) / 2, 0);
    across.rotation.y = Math.PI / 2;
    b.slab(name, color, section, z1 - z0, bevel, 0, across, holes);
  };
  /** One slab on each flank, `x` out from the middle. */
  const both = (
    name: string,
    color: string,
    profile: readonly ProfilePoint[],
    width: number,
    bevel: number,
    x: number,
    holes: readonly (readonly ProfilePoint[])[] = [],
  ) => {
    for (const s of [-1, 1]) b.slab(name, color, profile, width, bevel, s * x, undefined, holes);
  };
  /** Something stood on a turned part: a side profile `[z, radius]`, `a` round from the top toward the left. */
  const spoke = (name: string, color: string, profile: readonly ProfilePoint[], width: number, bevel: number, a: number) => {
    const at = b.pivot(`${name}Spoke`, 0, 0, 0, 0);
    at.rotation.z = a;
    b.slab(name, color, profile, width, bevel, 0, at);
  };

  // --- the launch tube, hollow as far as the chamber, with the notch at the top
  // of its mouth that a rocket is turned into ---
  const bore = round(0, 0, BORE_R, 20);
  run("tube", BODY, round(0, 0, TUBE_R, 20), CHAMBER_FRONT - 0.002, 0.765, 0, [bore]);
  const NOTCH = 0.16;
  const lip = (r: number) =>
    Array.from({ length: 21 }, (_, i): ProfilePoint => {
      const a = NOTCH + ((Math.PI - NOTCH) * 2 * i) / 20;
      return [Math.sin(a) * r, Math.cos(a) * r];
    });
  run("tubeLip", BODY, [...lip(TUBE_R), ...lip(BORE_R).reverse()], 0.765, TUBE_FRONT);
  turned("boreFloor", SUNK, [[BORE_FLOOR - 0.002, BORE_R], [BORE_FLOOR, BORE_R]]);

  // --- the chamber, coned down to the tube, with its welds standing on it ---
  turned("chamber", BODY, [
    [0.262, 0.0445], [0.283, 0.0445], [0.284, 0.0458], [0.29, 0.0458], [0.291, 0.0445],
    [0.4229, 0.0446], [CHAMBER_FRONT - 0.001, 0.0322], [CHAMBER_FRONT + 0.006, 0.0322], [CHAMBER_FRONT + 0.007, TUBE_R],
  ], 24);

  // --- the guard: two halves of lacquered wood round the back of the chamber
  // and the neck, held by three bands with a screw in the top of each ---
  turned("guard", WOOD, [
    [-0.3165, 0.0363], [-0.1211, 0.0372], [-0.1037, 0.0376], [-0.0824, 0.0381], [-0.062, 0.0408],
    [-0.0393, 0.045], [-0.0059, 0.0503], [0.02, 0.0518], [0.1, 0.0519], [0.235, 0.0514], [0.2735, 0.0512],
  ], 24);
  const seam: ProfilePoint[] = [
    [-0.316, 0.0369], [-0.1037, 0.0381], [-0.0824, 0.0386], [-0.062, 0.0413], [-0.0393, 0.0455], [-0.0059, 0.0508],
    [0.02, 0.0523], [0.1, 0.0524], [0.273, 0.0517], [0.273, 0.046], [0, 0.044], [-0.0824, 0.034], [-0.316, 0.032],
  ];
  // The halves meet on a slant, high on the right and low on the left.
  for (const a of [-0.5, Math.PI - 0.5]) spoke("guardSeam", WOOD_CUT, seam, 0.0016, 0, a);
  for (const [z0, z1, r, top] of [[0.2352, 0.2593, 0.0534, 0.0623], [-0.1211, -0.1037, 0.0395, 0.0473], [-0.3034, -0.2877, 0.0382, 0.0496]] as const) {
    turned("band", STEEL, [[z0, r], [z1, r]], 24);
    const z = (z0 + z1) / 2;
    b.slab("bandLug", STEEL, [[z - 0.0076, r - 0.002], [z - 0.0076, top - 0.002], [z - 0.0056, top], [z + 0.0056, top], [z + 0.0076, top - 0.002], [z + 0.0076, r - 0.002]], 0.013, 0.0012);
    b.pin("bandScrew", SUNK, 0.007, 0.0142, 0, top - 0.0052, z, "x");
  }

  // --- the bell: a long cone, a plain skirt, and the plate that keeps it out of
  // the mud. Open at the back, its throat in shadow ---
  turned("neckRing", STEEL, [[-0.3282, 0.0338], [-0.327, 0.036], [-0.3205, 0.036], [-0.3193, 0.0338], [-0.3165, 0.0338]]);
  turned("bell", BODY, [[-0.541, 0.0565], [-0.5215, 0.0565], [-0.5207, 0.0553], [-0.4638, 0.05], [-0.3321, 0.0331], [-0.3165, 0.0331]], 24);
  const throat = round(0, 0, 0.053, 24);
  run("plateIn", BODY, round(0, 0, 0.078, 28), -0.5455, -0.5405, 0.002, [throat]);
  run("plate", BODY, round(0, 0, 0.0851, 28), TUBE_REAR, -0.5445, 0.0018, [throat]);
  turned("throat", SUNK, [[-0.5414, 0.0526], [-0.541, 0.0526]], 24);

  // --- the sling's two loops: under the neck, and on the right by the muzzle ---
  b.box("slingBar", STEEL, 0.012, 0.007, 0.044, 0, -0.0385, -0.338);
  const loopRear: ProfilePoint[] = [[-0.361, -0.038], [-0.361, -0.05], [-0.357, -0.054], [-0.347, -0.054], [-0.343, -0.05], [-0.343, -0.038]];
  b.slab("slingLoop", STEEL, loopRear, 0.014, 0.0008, 0, undefined, [swell(loopRear, -0.352, -0.046, 0.6)]);
  b.box("slingLug", STEEL, 0.008, 0.014, 0.02, TUBE_R + 0.002, 0, 0.69);
  const loopFront: ProfilePoint[] = [[0.68, 0.011], [0.676, 0.006], [0.676, -0.018], [0.68, -0.023], [0.7, -0.023], [0.704, -0.018], [0.704, 0.006], [0.7, 0.011]];
  b.slab("slingLoop", STEEL, loopFront, 0.005, 0.0008, TUBE_R + 0.0075, undefined, [swell(loopFront, 0.69, -0.006, 0.74)]);

  // --- the irons, folded down on their feet: a leaf between two plates ---
  b.slab("frontFoot", STEEL, [[0.6806, 0.026], [0.6825, 0.049], [0.7572, 0.049], [0.7562, 0.026], [0.737, 0.026], [0.7422, 0.043], [0.6913, 0.043], [0.6935, 0.026]], 0.018, 0.0012);
  const frontPlate: ProfilePoint[] = [[0.7599, 0.0475], [0.7557, 0.064], [0.7508, 0.0704], [0.6795, 0.0717], [0.6767, 0.0646], [0.6799, 0.0475]];
  both("frontPlate", STEEL, frontPlate, 0.0032, 0.001, 0.0105, [round(0.7313, 0.0605, 0.0052, 12), round(0.7058, 0.0605, 0.0052, 12)]);
  b.slab("frontLeaf", BODY, swell(frontPlate, 0.718, 0.0595, 0.9), 0.0186, 0.001);
  b.pin("frontHinge", STEEL, 0.0065, 0.0272, 0, 0.0635, 0.684, "x");
  b.slab("rearFoot", STEEL, [[0.4021, 0.04], [0.4035, 0.063], [0.4145, 0.063], [0.4142, 0.04]], 0.026, 0.0012);
  b.slab("rearFoot", STEEL, [[0.3043, 0.04], [0.3043, 0.0471], [0.3199, 0.063], [0.3416, 0.063], [0.3416, 0.04]], 0.026, 0.0012);
  const rearPlate: ProfilePoint[] = [[0.4177, 0.061], [0.4158, 0.0797], [0.4101, 0.0904], [0.4, 0.0945], [0.338, 0.0932], [0.32, 0.0805], [0.3174, 0.061]];
  both("rearPlate", STEEL, rearPlate, 0.0035, 0.0012, 0.0128);
  b.slab("rearLeaf", BODY, swell(rearPlate, 0.368, 0.077, 0.92), 0.0232, 0.001);
  b.slab("rearWedge", STEEL, [[0.3869, 0.0814], [0.3848, 0.0917], [0.3486, 0.0922], [0.3389, 0.0846], [0.3582, 0.0703], [0.3806, 0.0728]], 0.0365, 0.0025);
  b.pin("rearHinge", STEEL, 0.008, 0.032, 0, 0.074, 0.3265, "x");

  // --- the trigger group: a cast housing under the tube, its guard in front and
  // its tang behind, and the hammer a thumb pulls down at the back ---
  const housing: ProfilePoint[] = [
    [0.5817, -0.022], [0.4856, -0.022], [0.4794, -0.0275], [0.4742, -0.0609], [0.4795, -0.0819], [0.469, -0.0922],
    [0.4581, -0.0991], [0.459, -0.1067], [0.4708, -0.109], [0.4845, -0.1188], [0.4979, -0.1135], [0.552, -0.1115],
    [0.5518, -0.0689], [0.5542, -0.0531], [0.5636, -0.0486], [0.5755, -0.0463], [0.5869, -0.044], [0.5856, -0.027],
  ];
  b.slab("housing", ALLOY, housing, 0.029, 0.002);
  b.slab(
    "guardLoop",
    ALLOY,
    [[0.6057, -0.038], [0.6077, -0.0731], [0.6053, -0.0837], [0.5933, -0.0942], [0.572, -0.1037], [0.5533, -0.1108], [0.543, -0.1108], [0.543, -0.034], [0.5869, -0.034]],
    0.019,
    0.002,
    0,
    undefined,
    [[[0.5985, -0.0695], [0.5975, -0.0581], [0.5905, -0.0503], [0.5755, -0.0463], [0.5636, -0.0486], [0.5542, -0.0531], [0.5518, -0.0689], [0.5533, -0.0998], [0.5703, -0.0955], [0.5881, -0.0877], [0.5965, -0.0808]]],
  );
  b.slab("frontLug", STEEL, [[0.6105, -0.022], [0.578, -0.022], [0.578, -0.0405], [0.6075, -0.0405]], 0.021, 0.0015);
  b.slab("trigger", STEEL, [[0.5545, -0.049], [0.5526, -0.0689], [0.5608, -0.0859], [0.5655, -0.0902], [0.5728, -0.0868], [0.5722, -0.0826], [0.5638, -0.0761], [0.5595, -0.0647], [0.5615, -0.047]], 0.009, 0.0012);
  b.slab("hammer", STEEL, [[0.4844, -0.082], [0.4768, -0.0875], [0.4613, -0.0733], [0.4525, -0.0693], [0.4436, -0.0696], [0.4442, -0.0633], [0.4523, -0.0572], [0.4579, -0.0586], [0.4573, -0.0649], [0.4638, -0.0622], [0.478, -0.0565]], 0.009, 0.0012);
  b.slab("rearLug", STEEL, [[0.4832, -0.022], [0.4553, -0.022], [0.4441, -0.0293], [0.4438, -0.039], [0.451, -0.0398], [0.4524, -0.0502], [0.4626, -0.0545], [0.478, -0.0504], [0.4793, -0.0365]], 0.02, 0.0015);
  b.pin("firingPin", STEEL, 0.009, 0.014, 0, -0.0565, 0.4605, "y");
  for (const [z, y, d] of [[0.5622, -0.038, 0.0085], [0.4903, -0.0305, 0.0085], [0.5154, -0.0393, 0.0055], [0.5408, -0.0786, 0.0092], [0.545, -0.1015, 0.0085], [0.5007, -0.0885, 0.0085]] as const) {
    b.pin("housingScrew", STEEL, d, 0.0302, 0, y, z, "x");
  }
  b.pin("lugScrew", ALLOY, 0.007, 0.022, 0, -0.0312, 0.5984, "x");

  // --- the two grips: an alloy plate between two fluted cheeks, both square to
  // the bore ---
  const grip = (name: string, cheek: readonly ProfilePoint[], z: number, y: number, flutes: readonly (readonly [z: number, top: number, foot: number])[], screw: readonly [z: number, y: number]) => {
    b.slab(`${name}Plate`, ALLOY, swell(cheek, z, y, 1.025), 0.01, 0.0012);
    both(`${name}Cheek`, WOOD, cheek, 0.0155, 0.0045, 0.0123);
    for (const [fz, top, foot] of flutes) for (const s of [-1, 1]) b.box(`${name}Flute`, WOOD_CUT, 0.001, top - foot, 0.0013, s * 0.0198, (top + foot) / 2, fz);
    b.pin(`${name}Screw`, STEEL, 0.0095, 0.0412, 0, screw[1], screw[0], "x");
  };
  grip(
    "grip",
    [[0.5495, -0.1105], [0.4979, -0.1125], [0.4864, -0.1185], [0.481, -0.2222], [0.4872, -0.2365], [0.5378, -0.2381], [0.5512, -0.2243], [0.5536, -0.2137]],
    GRIP_Z, -0.174,
    [-3, -2, -1, 0, 1, 2, 3].map((i) => [GRIP_Z + i * 0.0072, -0.122, -0.224] as const),
    [0.519, -0.1631],
  );
  grip(
    "rearGrip",
    [[0.3456, -0.0415], [0.2526, -0.0415], [0.2479, -0.0502], [0.261, -0.0665], [0.2654, -0.0805], [0.2691, -0.1696], [0.2751, -0.1783], [0.3137, -0.1793], [0.3286, -0.1676], [0.3324, -0.1556], [0.3305, -0.0626], [0.3424, -0.0497]],
    REAR_GRIP_Z, -0.11,
    [-3, -2, -1, 0, 1, 2, 3].map((i) => [REAR_GRIP_Z + i * 0.0072, -0.06, -0.166] as const),
    [0.301, -0.1051],
  );
  b.slab("rearGripLug", STEEL, [[0.349, -0.036], [0.249, -0.036], [0.252, -0.046], [0.346, -0.046]], 0.024, 0.0015);

  // --- the rail along the chamber's left, and the sight's foot clamped to it ---
  b.slab("rail", STEEL, [[0.4519, 0.0012], [0.4503, 0.022], [0.305, 0.0225], [0.3015, 0.013], [0.3069, 0.0012]], 0.011, 0.0012, -0.0465);
  // The arm rises off the foot in two legs to the underside of the housing. It is
  // capped by the picture's own floor at its FRONT, where that is lowest.
  const armTop = SIGHT_Y - opticBore(HOUSING_FRONT) - 0.001;
  b.slab("foot", OPTIC, [[0.434, -0.004], [0.44, 0.004], [0.44, 0.021], [0.432, 0.03], [0.322, 0.03], [0.314, 0.021], [0.314, 0.004], [0.32, -0.004]], 0.02, 0.0025, -0.062);
  b.slab(
    "arm",
    OPTIC,
    [[0.43, 0.026], [0.424, 0.05], [0.42, armTop], [0.35, armTop], [0.33, 0.056], [0.326, 0.026]],
    0.011,
    0.0018,
    -0.0685,
    undefined,
    [[[0.411, 0.041], [0.405, 0.077], [0.364, 0.077], [0.346, 0.054], [0.344, 0.041]]],
  );
  b.pin("clampBolt", STEEL, 0.012, 0.012, -0.075, 0.012, 0.335, "x");
  b.slab("clampLever", STEEL, [[0.34, 0.006], [0.34, 0.017], [0.398, 0.0145], [0.404, 0.011], [0.398, 0.0075]], 0.0055, 0.0012, -0.0755);

  // Everything above is the LAUNCHER, and it is merged before the round is
  // built for the reason the rifle merges before its magazine: what comes out
  // of a weapon cannot be inside the weapon's own colour groups.
  b.merge("rpg", root);

  // --- the ROUND: an over-calibre head standing out past the muzzle, the ring of
  // nozzles behind it that stops it going further in, and the motor inside the
  // tube ---
  //
  // It is the loaded rocket, so it is drawn as one — and it is the one part of
  // this weapon that visibly LEAVES when it is fired, which is what makes it a
  // joint of its own rather than more launcher. See `WeaponParts.warhead`.
  //
  // **The motor is the half of the round that makes the load READ**, and it is
  // invisible for as long as nothing is happening to it: seated, all 0.39 of it
  // is inside the tube. Pulled forward for a reload it comes out of the bore —
  // over a quarter of a metre of motor leaving and going back in is the gesture,
  // where a warhead sliding about in front of an unchanged muzzle would read as
  // the head coming loose. A real round has as much again behind it, a paper
  // tube of launching charge, which is left off because an arm cannot carry it
  // clear of the mouth inside the frame.
  const warhead = b.joint(`${prefix}_warhead`, root);
  turned("nose", ROCKET_BAND, [[1.223, 0.0127], [1.2344, 0.0122], [1.2385, 0.0095], [1.24, 0.005]], 16);
  turned("fuze", ROCKET_HEAD, [[1.19, 0.0157], [1.2235, 0.0156]], 16);
  turned("head", ROCKET_HEAD, [
    [0.782, 0.0293], [0.832, 0.0293], [0.858, 0.0306], [0.897, 0.0388], [0.936, 0.0483], [0.975, 0.0561],
    [1.0059, 0.0591], [1.0449, 0.0589], [1.066, 0.0431], [1.1944, 0.0156],
  ], 24);
  turned("crimp", STEEL, [[1.0265, 0.0592], [1.0275, 0.0598], [1.0305, 0.0598], [1.0315, 0.0592]], 24);
  // The nose cone's eight ribs, and the six nozzles' fairings.
  for (let i = 0; i < 8; i++) {
    spoke("rib", ROCKET_HEAD, [[1.072, 0.038], [1.19, 0.013], [1.184, 0.0202], [1.08, 0.0425]], 0.0062, 0.0008, ((i + 0.5) / 8) * Math.PI * 2);
  }
  for (let i = 0; i < 6; i++) {
    spoke("nozzle", ROCKET_HEAD, [[0.838, 0.026], [0.834, 0.0302], [0.786, 0.0466], [0.7815, 0.0452], [0.7815, 0.026]], 0.0225, 0.0035, (i / 6) * Math.PI * 2);
  }
  // The pin on its shoulder that turns home into the notch.
  b.box("index", ROCKET_BAND, 0.0062, 0.008, 0.012, 0, 0.0302, 0.774);
  turned("motor", ROCKET_MOTOR, [[0.4, 0.0272], [0.7825, 0.0272]]);
  for (const [z0, z1] of [[0.755, 0.7825], [0.57, 0.576], [0.507, 0.513], [0.411, 0.448]] as const) {
    turned("motorBand", ROCKET_BAND, [[z0, 0.0279], [z1, 0.0279]]);
  }
  turned("motorTail", SUNK, [[0.392, 0.019], [0.4005, 0.0262]]);
  b.merge("rpgRound", warhead);
  // **The round turns about the ROUND, and it takes a pivot point to say so.**
  // The joint is at the weapon's own origin, which is the shoulder — half a metre
  // BEHIND the rocket — so a tilt of the joint is a tilt of a half-metre lever
  // and the round swings through an arc rather than turning in a hand: the offer
  // tilt alone would put a round that is supposed to be out of frame in the
  // middle of it. `Joint.setPivotPoint` leaves `position` a translation in the
  // parent's frame and leaves the joint at identity when nothing is set, so
  // `stow()` and `WeaponParts.warhead`'s "position is a pure offset from seated"
  // both still hold; only the centre of rotation moves. It is on the bore, so the
  // index roll about z is unaffected either way — this is for the two axes that
  // are not.
  warhead.setPivotPoint(new Vector3(0, 0, ROUND_PIVOT_Z));

  // Taken after the round's merge and before the sight's, exactly as the rifle
  // takes it after its magazine: a finish paints what the weapon IS and excludes
  // the optic bolted to it.
  const finish = b.takeFinish();

  const sight = buildRpgSight(b, root, prefix, run);

  return {
    root,
    // The tip of the warhead. It is where the rocket leaves, so the flash and
    // the launch point are both here rather than at the tube's own mouth.
    muzzle: new Vector3(0, 0, 1.24),
    // Nothing is ejected — see `Player.tryShot`, which does not tell its
    // picture `fired` for an AT item. The port is the bell so that anything
    // that reads this landmark reads the end the gas actually leaves by.
    ejectPort: new Vector3(0, 0, TUBE_REAR),
    trigger: TRIGGER,
    grip: { hand: GRIP_HAND, elbow: GRIP_ELBOW, hold: { ...onPistolGrip(0, 0, 0, TRIGGER), at: [0, PALM_Y, PALM_Z], slide: 0 } },
    support: { elbow: SUPPORT_ELBOW, hold: { ...onForegrip(REAR_GRIP_Y, REAR_GRIP_Z, 0, 0.056), radius: 0.034, slide: 0 } },
    warhead,
    sights: { kind: "fixed", sight: "prism", assembly: sight },
    finish,
    meshes: b.meshesOn(root, true),
  };
}

/** `buildRpg`'s own: a section run along the bore. */
type Run = (
  name: string,
  color: string,
  section: readonly ProfilePoint[],
  z0: number,
  z1: number,
  bevel?: number,
  holes?: readonly (readonly ProfilePoint[])[],
) => void;

/**
 * The launcher's own optic, a PGO-7: a square housing over the bracket with the
 * eyepiece run back out of it to a rubber cup, and a lit chevron standing in
 * its bore.
 *
 * Fixed rather than fitted for the same reason the sidearm's notch is — there
 * is no rail here to take anything else — and it reports a `sightCenter` like
 * every other assembly in the kit, which is the whole of what `applyFit`
 * needs to put the reticle on the axis the rockets fly down.
 *
 * It borrows `prism`'s entry in `CONFIG.sights` rather than declaring one:
 * the real one is 2.7x, and the eye relief and the aimed FOV that come with the
 * prism's 2.5x are the same picture through the same glass. **It is a straight
 * tube where the real one is a periscope**, its objective stood above its
 * eyepiece, because here the eye really is looking through it.
 */
function buildRpgSight(b: WeaponBuild, parent: Joint, prefix: string, run: Run): SightAssembly {
  const node = b.joint(`${prefix}_sight_rpg`, parent);

  /** A ring on the SIGHT's axis from `d0` to `d1`, cut to the bore its far rim needs or to a wider one. */
  const ring = (name: string, color: string, r: number, d0: number, d1: number, bevel = 0.0012, bore = 0): void =>
    run(name, color, round(SIGHT_X, SIGHT_Y, r, OPTIC_SIDES), SIGHT_Z + d0, SIGHT_Z + d1, bevel, [
      round(SIGHT_X, SIGHT_Y, Math.max(bore, opticBore(d1)), OPTIC_SIDES),
    ]);

  // The cup, wider at the eye, and HOLLOW: aimed, it is all a player sees of the
  // sight, and cut to the bore it is a flat black disc with a hole in it. Inside
  // it the glass is stepped down to, ring by ring.
  ring("opticCup", RUBBER, 0.0272, -0.112, -0.1, 0.0012, 0.0238);
  ring("opticCup", RUBBER, 0.0252, -0.1005, -0.087, 0.0012, 0.0222);
  ring("opticFocus", OPTIC, 0.0252, -0.0875, -0.066, 0.0012, 0.0202);
  ring("opticGlassRim", STEEL, 0.0224, -0.071, -0.066, 0.0007, 0.0186);
  for (let i = 0; i < 18; i++) {
    const a = ((i + 0.5) / 18) * Math.PI * 2;
    b.box("opticKnurl", OPTIC, 0.0042, 0.0016, 0.0165, SIGHT_X + Math.sin(a) * 0.0252, SIGHT_Y + Math.cos(a) * 0.0252, SIGHT_Z - 0.0767, undefined, -a);
  }
  ring("opticEyepiece", OPTIC, 0.0232, -0.0665, HOUSING_REAR + 0.001);
  ring("opticCollar", STEEL, 0.0247, -0.034, -0.029, 0.0008);

  // The housing: square-shouldered, higher than it is deep, round the same bore.
  const housing: ProfilePoint[] = [[-0.031, -0.013], [-0.0195, -0.0305], [0.0195, -0.0305], [0.031, -0.013], [0.031, 0.031], [0.021, 0.043], [-0.021, 0.043], [-0.031, 0.031]];
  run("opticHousing", OPTIC, housing.map(([x, y]): ProfilePoint => [SIGHT_X + x, SIGHT_Y + y]), SIGHT_Z + HOUSING_REAR, SIGHT_Z + HOUSING_FRONT, 0.003, [
    round(SIGHT_X, SIGHT_Y, opticBore(HOUSING_FRONT), OPTIC_SIDES),
  ]);
  ring("opticHood", OPTIC, 0.0303, HOUSING_FRONT - 0.001, HOOD_FRONT);
  // The range drum on top, and the deflection knob on the LEFT, the side away
  // from the launch tube.
  const top = SIGHT_Y + 0.043;
  b.pin("opticDrumFoot", OPTIC, 0.027, 0.005, SIGHT_X, top + 0.0015, SIGHT_Z + 0.018, "y");
  b.pin("opticDrum", STEEL, 0.021, 0.008, SIGHT_X, top + 0.0065, SIGHT_Z + 0.018, "y");
  b.pin("opticKnobFoot", OPTIC, 0.03, 0.005, SIGHT_X - 0.033, SIGHT_Y + 0.008, SIGHT_Z + 0.017, "x");
  b.pin("opticKnob", STEEL, 0.023, 0.01, SIGHT_X - 0.0395, SIGHT_Y + 0.008, SIGHT_Z + 0.017, "x");
  for (const y of [-0.012, 0.03]) for (const z of [-0.011, 0.045]) {
    b.pin("opticScrew", STEEL, 0.005, 0.0015, SIGHT_X - 0.0312, SIGHT_Y + y, SIGHT_Z + z, "x");
  }
  b.merge("rpgSight", node);

  // The chevron: two short bars meeting at a point. Its size is a share of the
  // CONE at its own depth rather than a length, so it reads the same against the
  // picture if the bore is ever re-solved, exactly as the prism's caret does.
  const retDz = HOUSING_FRONT - 0.002;
  const armLen = PRISM_CONE * (eyeDistance("prism") + retDz) * 0.5;
  for (const side of [-1, 1] as const) {
    const a = 0.6;
    const bar = b.lit(
      new Part(`${prefix}_rpgChevron`, createBox({ width: 0.0012, height: armLen, depth: 0.0013 })),
      node,
    );
    // Each arm is hung from the axis so its TOP end lands on it, which is what
    // makes the apex the aim point rather than something near it.
    bar.rotation.z = side * a;
    bar.position.set(
      SIGHT_X + (side * Math.sin(a) * armLen) / 2,
      SIGHT_Y - (Math.cos(a) * armLen) / 2,
      SIGHT_Z + retDz,
    );
  }

  const sightCenter = b.joint(`${prefix}_rpg_sightCenter`, node);
  sightCenter.position.set(SIGHT_X, SIGHT_Y, SIGHT_Z);
  return { root: node, sightCenter, meshes: b.meshesOn(node) };
}

/** The motor's fire (unlit). */
const ROCKET_FLAME = "#ffb046";

/**
 * One rocket in flight, at WORLD scale — everything above this function is in
 * the viewmodel's units and none of those numbers may be carried down here —
 * as the three parts of its kit (`pieceKit`): the head, the merged tail hung
 * from it, and the flame hung from it.
 *
 * It is the head that stood in the tube — ribbed nose, swell, neck, nozzles —
 * on its motor with the four fins sprung open, and it is drawn several times
 * the size it really is, because at a rocket's range the true one is a speck.
 * Even so what a player tracks across a street is the FLAME rather than the
 * body, which is why that is a separate part and unlit: it is the tell, the way
 * the grenade's pip is, and it has to be readable against a night village and an
 * afternoon one alike.
 *
 * A rocket is dressing with a warhead on it: no `solid` flag, no `WorldBox`,
 * not pickable. Nothing shoots one down, walks into one or takes cover behind
 * one, and the only thing that stops one is the step ray `AntiTankSystem`
 * casts along its own flight.
 */
export function rocketParts(mats: CelMaterialFactory, name: string): PiecePart[] {
  const r = CONFIG.equipment.rpg.rocket.radius;
  /** Turned about the flight, `[z, radius]` from the back to the front, both in `r`. */
  const turned = (part: string, rows: readonly (readonly [z: number, r: number])[], n: number): Part => {
    const p = loft(part, rows.map(([z, w]) => ({ y: z * r, w: w * 2 * r, d: w * 2 * r, n })));
    p.rotation.x = Math.PI / 2;
    return p;
  };
  const head = bakePartTransform(turned(name, [
    [-1.65, 0.6], [-1.6, 0.62], [-1.15, 0.42], [-0.9, 0.44], [-0.35, 0.74], [0.05, 0.86], [0.35, 0.86], [0.55, 0.64], [1.35, 0.22], [1.6, 0.2], [1.7, 0.1],
  ], 10));
  head.material = mats.get(ROCKET_HEAD);

  // The motor and its fins, behind the head. Merged in rather than parented, so
  // a rocket's tail is one part and one draw.
  const motor = turned(`${name}Boom`, [[-4.2, 0.3], [-1.6, 0.36]], 8);
  const fins: Part[] = [motor];
  for (let i = 0; i < 2; i++) {
    // Each blade goes right through the motor and stands out of both sides.
    const fin = new Part(`${name}Fin`, createBox({ width: r * 1.9, height: r * 0.1, depth: r * 1.2 }));
    fin.rotation.z = (i / 2) * Math.PI;
    fin.position.z = -r * 3.6;
    fins.push(fin);
  }
  // `MergeMeshes`' mesh, name and all: the boom's name and `_merged`.
  const tail = new Part(`${motor.name}_merged`, mergeParts(fins));
  tail.material = mats.get(ROCKET_MOTOR);

  // **A parked rocket is switched off WHOLE** (`Piece.enabled`): the head,
  // the tail and the motor are one piece, which is what a body made of three
  // parts needs.

  // The motor. Unlit, un-outlined and deliberately a stubby cone rather than a
  // sphere: it is what says which way the thing is pointing at the range a
  // rocket is actually read at.
  const flamePart = new Part(
    `${name}Flame`,
    createCylinder({ height: r * 4, diameterTop: r * 1.5, diameterBottom: r * 0.2, tessellation: 6 }),
  );
  flamePart.rotation.x = -Math.PI / 2;
  const flame = bakePartTransform(flamePart);
  flame.position.z = -r * 6;
  flame.material = mats.getEmissive(ROCKET_FLAME);
  flame.metadata = { noInk: true };

  // Ink, or a dark warhead crossing a dark street is a hole in the picture
  // rather than a thing arriving — the same argument the grenade's outline
  // makes, against a body moving forty times faster.
  return [
    { part: head, cel: ROCKET_HEAD, unlit: null, parent: -1 },
    { part: tail, cel: ROCKET_MOTOR, unlit: null, parent: 0 },
    { part: flame, cel: null, unlit: ROCKET_FLAME, parent: 0 },
  ];
}
