/**
 * MineModel.ts — What an anti-tank mine looks like, in the hands and on the
 * ground.
 * Returns `WeaponParts` exactly as the six guns do, so `ViewModel` carries it
 * with nothing re-tuned, plus `minePieceParts` for the one `AntiTankSystem`
 * lays and `AntiTankFx` draws.
 * Invariants: the carried mine is assembled at the origin with the root at
 * identity and merged before it is moved — `weaponKit.ts` owns that contract
 * and the primitives. The laid mine is DRESSING: no `solid` flag, no
 * `WorldBox`, not pickable. A tank drives THROUGH it and the trigger is a
 * distance test, never a collision. Both are built as `Part`s on
 * `src/geometry/` buffers: the carried one's become SEGMENTS our renderer
 * draws (`WeaponBuild.merge` and `lit`, `BABYLON_EXIT.md` X4.3c), and the
 * laid one's the KIT our renderer draws every laid mine as an instance of
 * (`entities/pieces.ts`, X4.4b) — neither is a mesh.
 *
 * Two builders in one file for the reason `RpgModel` is one: the plate a
 * player is holding and the plate lying in the road are the same object, and
 * the tell that says a laid one is ARMED is the same lamp that is dark in the
 * hands.
 *
 * **It is the one thing in the kit that is not a weapon at all**, and every
 * odd thing about this file follows from that. There is no muzzle, nothing is
 * ejected, and the "sight" is a point above the plate that exists only
 * because `applyFit` derives an aimed pose from one — aiming a mine brings it
 * closer to the eye and does nothing else, which is exactly what looking hard
 * at a thing in your hands does.
 */
import type { Hold } from "./hand";
import { Vector3 } from "../math";
import { createCylinder, createSphere } from "../geometry/primitives";
import { type CelMaterialFactory } from "../shaders/CelShader";
import { Part } from "../world/parts";
import type { PiecePart } from "./pieces";
import {
  BODY,
  METAL,
  POLYMER,
  RUBBER,
  WeaponBuild,
  type SightAssembly,
  type WeaponParts,
} from "./weaponKit";
import type { Joint } from "./rigJoints";
import type { ViewTree } from "./viewTree";

/** The plate's outside diameter, in weapon units (~1.4 per metre). */
const PLATE_DIA = 0.42;

/** The firing hand, and each arm's elbow. */
const GRIP_HAND = new Vector3(0.13, -0.13, -0.05);
const GRIP_ELBOW = new Vector3(0.34, -0.5, -0.34);
const SUPPORT_ELBOW = new Vector3(-0.34, -0.5, -0.34);
/** Each palm up under its own side of the plate, the thumb over the rim, `side` +1 the right. */
const underPlate = (side: number): Hold => ({
  at: [side * 0.15, -0.109, -0.02],
  along: [-side * 0.88, 0, -0.47],
  fingers: [-side * 0.47, 0, 0.88],
  radius: 0,
  right: side > 0,
  thumbAlong: [side * 0.1, 0.9, 0.4],
});

/**
 * Builds the carried mine: a shallow steel plate held flat in both hands, with
 * a pressure plate on top and a fuze well in the middle of it.
 *
 * Local +z is still "forward" and the plate lies FLAT in that frame — face up,
 * pointing away from the player — because that is how you carry one and
 * because it is what makes the shape read at all. Stood on its edge like a
 * weapon it is a disc seen end-on, which is a bar.
 *
 * ~40 parts, merged to one mesh per colour like every other model here.
 */
export function buildMine(
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
): WeaponParts {
  const root = view.joint(`${prefix}_mine`, parent);
  const b = new WeaponBuild(mats, prefix, view, root);

  // The plate itself, lying flat: a squat cylinder standing on its own axis,
  // so it is built with `pin` on the Y axis rather than with `tube`.
  b.pin("body", BODY, PLATE_DIA, 0.075, 0, -0.07, 0, "y");
  b.pin("rim", METAL, PLATE_DIA + 0.02, 0.022, 0, -0.098, 0, "y");
  // The pressure plate, proud of the body, and the ring of bolts around it.
  b.pin("pressure", POLYMER, PLATE_DIA * 0.68, 0.03, 0, -0.02, 0, "y");
  b.pin("fuze", METAL, PLATE_DIA * 0.24, 0.036, 0, 0.002, 0, "y");
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.box(
      "bolt",
      METAL,
      0.026,
      0.014,
      0.026,
      Math.sin(a) * PLATE_DIA * 0.42,
      -0.03,
      Math.cos(a) * PLATE_DIA * 0.42,
    );
  }
  // The carrying handle, a strap across the middle of the underside, and the
  // two lugs it is slung from: short, so the hands have flat steel to lie on
  // either side of it.
  b.box("handle", RUBBER, 0.15, 0.02, 0.05, 0, -0.128, 0);
  for (const side of [-1, 1] as const) {
    b.box("lug", METAL, 0.03, 0.036, 0.05, side * 0.075, -0.115, 0);
  }
  // The arming key, standing off the rim where a thumb reaches it.
  b.box("keyBody", METAL, 0.05, 0.03, 0.03, 0, -0.05, -PLATE_DIA / 2);
  b.box("keyLever", RUBBER, 0.016, 0.026, 0.05, 0, -0.05, -PLATE_DIA / 2 - 0.03);

  b.merge("mine", root);
  const finish = b.takeFinish();

  const sight = buildMineTell(b, root, prefix);

  return {
    root,
    // Nothing leaves this weapon, so both landmarks are the fuze — anything
    // that reads one gets a point on the object rather than a point in space.
    muzzle: new Vector3(0, 0.02, 0),
    ejectPort: new Vector3(0, 0.02, 0),
    grip: { hand: GRIP_HAND, elbow: GRIP_ELBOW, hold: underPlate(1) },
    support: { elbow: SUPPORT_ELBOW, hold: underPlate(-1) },
    sights: { kind: "fixed", sight: "iron", assembly: sight },
    finish,
    meshes: b.meshesOn(root, true),
  };
}

/**
 * The fuze lamp on the carried mine, and the point ADS puts on the camera
 * axis.
 *
 * A `SightAssembly` because that is the shape `WeaponParts` takes and the
 * shape `applyFit` derives an aimed pose from — but there is nothing to look
 * through, so the "sight centre" is simply a hand's breadth above the fuze.
 * What aiming a mine does is hold it up in front of your face, and that is
 * both the honest animation and exactly what falls out of the derivation.
 */
function buildMineTell(
  b: WeaponBuild,
  parent: Joint,
  prefix: string,
): SightAssembly {
  const node = b.joint(`${prefix}_mine_tell`, parent);

  const lamp = b.lit(
    new Part(`${prefix}_mineLamp`, createSphere({ diameter: 0.03, segments: 6 })),
    node,
  );
  // Proud of the fuze's own ink shell, the rule every lit part in the kit
  // follows.
  lamp.position.set(0, 0.028, 0);

  const sightCenter = b.joint(`${prefix}_mine_sightCenter`, node);
  sightCenter.position.set(0, 0.14, 0.02);
  return { root: node, sightCenter, meshes: b.meshesOn(node) };
}

/** The plate's paint, the pressure plate's, and the fuze lamp's (unlit). */
const MINE_BODY = "#3a3f34";
const MINE_PLATE = "#22261f";
const MINE_LAMP = "#ff4a3a";

/**
 * One laid mine at WORLD scale — everything above this function is in the
 * viewmodel's units and none of those numbers may be carried down here — as
 * the three parts of its kit (`pieceKit`): the plate, the pressure plate hung
 * from it and the fuze lamp hung from it, each painted and placed as its mesh
 * was until `BABYLON_EXIT.md` X4.4b.
 *
 * A third of a metre across and eight centimetres proud of the road, which is
 * what a real one is and small enough that the thing a driver has to spot is
 * the LAMP. That lamp is the whole of the warning a mine gives, the way the
 * pip is the whole of the warning a grenade gives, and it is off for
 * `armTime` after the mine goes down and lit for the rest of its life — so a
 * mine you can see is a mine that is live, and one still winking out is one
 * you could still drive over.
 *
 * A mine is dressing with a fuze on it: no `solid` flag, no `WorldBox`, not
 * pickable. A tank drives THROUGH the piece, and what sets it off is
 * `AntiTankSystem`'s distance test against the hull's centre.
 */
export function minePieceParts(mats: CelMaterialFactory, name: string): PiecePart[] {
  // Nothing here is derived from `CONFIG.equipment.mine`: the trigger radius
  // is four metres of ground a hull has to be over, and a plate drawn that
  // size would be a manhole cover. What the mine LOOKS like is a mine.
  const body = new Part(name, createCylinder({ height: 0.08, diameter: 0.34, tessellation: 10 }));
  body.material = mats.get(MINE_BODY);

  const plate = new Part(`${name}Plate`, createCylinder({ height: 0.04, diameter: 0.22, tessellation: 10 }));
  plate.position.y = 0.055;
  plate.material = mats.get(MINE_PLATE);

  const lamp = new Part(`${name}Lamp`, createSphere({ diameter: 0.07, segments: 6 }));
  // Standing proud of the plate's ink shell — the grenade pip's rule, and for
  // the same reason: it is the only warning the thing gives.
  lamp.position.y = 0.095;
  lamp.material = mats.getEmissive(MINE_LAMP);
  lamp.metadata = { noInk: true };
  // The lamp is switched INSIDE a laid mine — dark while it arms, lit once
  // it is live — so it keeps its own switch (`PieceNode.visible`) on top of
  // the piece's (`Piece.enabled`).

  // Ink, or a dark plate on a dark road is invisible from the one direction it
  // matters from — which for the object a driver is meant to notice in time is
  // the whole ball game.
  return [
    { part: body, cel: MINE_BODY, unlit: null, parent: -1 },
    { part: plate, cel: MINE_PLATE, unlit: null, parent: 0 },
    { part: lamp, cel: null, unlit: MINE_LAMP, parent: 0 },
  ];
}
