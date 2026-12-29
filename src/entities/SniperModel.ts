/**
 * SniperModel.ts — Builds the bolt-action sniper rifle, an Accuracy
 * International AXMC in .308 with the 24 inch barrel, measured off square-on
 * photographs of the AX, hangs the same optics off its rail, and hands back the
 * one part of a weapon in this kit that is worked by hand.
 * Returns WeaponParts exactly as RifleModel and DmrModel do: every builder is
 * interchangeable to everything above it, which is what lets `ViewModel` carry
 * any of them.
 * Invariants: assembled at the origin with the root at identity and merged
 * before it is moved — `weaponKit.ts` owns that contract and the primitives.
 * The optics are `optics.ts`'s, built against `MOUNT` rather than re-tuned.
 * Invariant: the BOLT is built about the bore and merged into a node of its
 * own — see `WeaponParts.bolt`, and `CONFIG.viewmodel.cycle` for what moves it.
 * It lies in a port that is really cut through the action, so nothing static may
 * be drawn inside that port or it stays behind when the bolt is drawn.
 * Invariant: a colour group is a ROLE, not a material. This rifle is machined
 * where the rest of the kit is moulded, and its chassis, forend and stock are
 * POLYMER all the same, the furniture role: METAL is the ACCENT group and the
 * MIRROR rung of six finishes, and on anything this size it clips to white. The
 * bolt is a dark steel of its own that no finish reaches, as the magazine, the
 * bipod and the brake are black on all of them.
 * Never: a height or a length authored by eye. The photograph was scaled off its
 * own rail slots (10 mm apart), and what a bolt gun drawn from memory gets wrong
 * is depth: a well, a guard and a magazine hung too far under a bore that is
 * itself only 31 mm under the rail (`docs/weapons.md`, "The sniper rifle").
 */
import { Vector3 } from "../math";
import type { CelMaterialFactory } from "../shaders/CelShader";
import { foldedBipod } from "./bipod";
import type { ProfilePoint } from "./facet";
import { buildOptics, ironSightFloor, type OpticMount } from "./optics";
import {
  onPistolGrip,
  underHandguard,
  BODY,
  KIT_BLACK,
  METAL,
  POLYMER,
  RUBBER,
  spanRing,
  WeaponBuild,
  type WeaponParts,
} from "./weaponKit";
import type { Joint } from "./rigJoints";
import type { ViewSegment, ViewTree } from "./viewTree";

/**
 * Height of the bore above the origin: down the middle of the ejection port.
 * The barrel, the forend that floats round it, the brake and the bolt are all
 * written against this, and the bolt's joint is hung from it (`boltSeat`).
 */
const BORE_Y = 0.0425;

/** Top face of the rail, 31 mm over the bore: a third less than the marksman rifle's, there being no gas system between them. */
const RAIL_TOP = 0.086;

/** The flat the rail stands on, one line from the back of the action to the last tooth. */
const DECK = 0.0785;

/** The back of the action and its front face, and the hood that carries the rail out over the bolt handle. */
const ACTION_REAR = -0.0884;
const ACTION_FRONT = 0.1768;
const HOOD_REAR = -0.1203;

/** The ejection port, which is cut through the right wall: the bolt is seen lying in it, and seen to leave it. */
const PORT = { z0: -0.0474, z1: 0.081, y0: 0.0292, y1: 0.0553 } as const;

/** The forend: a regular octagon round the bore, 42 mm across its flats, and where it ends. */
const FOREND_R = 0.0291;
const FOREND_FRONT = 0.7331;

/** The 24 inch barrel's own length out of the forend, and the brake on the end of it. */
const BRAKE_REAR = 0.8543;
const MUZZLE_Z = 0.9632;

/**
 * Where the rifle offers its rail.
 *
 * The rail starts where the real one does, over the front of the bolt handle,
 * so the rear station is ahead of the bolt and the shroud stands in open air
 * behind it. The folded rear leaf hangs a few millimetres off the back, and its
 * base stands clear of the long scope's rear ring.
 *
 * `ironFrontZ` is the DMR's number for the DMR's reason: it is where the holo's
 * view cone reaches the folded front leaf's top. The teeth stop at 0.565 because
 * a tooth past that is in a scope's own picture (`RAIL_REACH` in `optics.ts`),
 * and so is the deck under it, which stops with them.
 */
const MOUNT: OpticMount = {
  railTop: RAIL_TOP,
  mountZ: 0.02,
  ironRearZ: -0.1,
  ironFrontZ: 0.53,
};

/**
 * How far the butt is wound out from closed: 30 mm, for a man in a plate
 * carrier. It is what bares the black slide between the butt and the frame.
 */
const BUTT_OUT = 0.042;

/**
 * The cheek piece's top: a finger under the rail, as the photograph has it, and
 * never higher than the irons allow (`ironSightFloor`, less a few millimetres of
 * daylight), because the eye behind an aperture is behind the front of it.
 */
const COMB_FRONT_Z = -0.3332;
const COMB_TOP = Math.min(0.0765, ironSightFloor(MOUNT, COMB_FRONT_Z) - 0.006);

/**
 * The bolt handle, in the frame it is built and animated in.
 *
 * `BOLT_REST` is the angle it hangs at, measured the way every radial part in
 * this kit is — from +y, turning toward +x — so `(sin, cos)` is the direction
 * and `rotZ = -angle` turns a part onto it. The handle points right and 30 deg
 * down, and `CONFIG.viewmodel.cycle.liftTurn` is AI's own 60 deg throw, which
 * ends it 30 deg up: under the hood, and outboard of any scope's rings. This
 * file owns where the part is and the viewmodel what is done to it, and the two
 * numbers are a PAIR.
 *
 * It leaves the bolt square and bends back to a knob over the trigger; `KNOB_R`
 * is the knob's distance from the bore, which makes the rifle the 100 mm wide
 * its maker says it is.
 */
const BOLT_REST = (Math.PI * 2) / 3;
const BOLT_Z = -0.0963;
const KNOB_Z = -0.1319;
const KNOB_R = 0.1046;
const KNOB_BALL = 0.0165;
const BOLT_DIR = { x: Math.sin(BOLT_REST), y: Math.cos(BOLT_REST) };

/** The bolt's own steel: a step up from the black of the port it lies in, and matt, or it lights up like a lamp. */
const BOLT_STEEL = "#343943";

/** The middle of the trigger's face, where the firing finger's pad lies. */
const TRIGGER = new Vector3(0, -0.0629, -0.1206);
/** The grip's pivot: under the web of the hand, a finger's breadth over the trigger. */
const GRIP_AT = { y: -0.0508, z: -0.19, rake: 0.33 } as const;
/**
 * The firing hand, which a reload turns the weapon about, and each arm's elbow,
 * in weapon-local units. The support hand has the chassis's own forend grip in
 * it: round the bare octagon ahead of that, the fingertips come up over the rail
 * and into a scope's picture.
 */
const GRIP_HAND = new Vector3(0.02, -0.109, -0.198);
const GRIP_ELBOW = new Vector3(0.26, -0.509, -0.573);
const SUPPORT_ELBOW = new Vector3(-0.3, -0.5, 0);

/** One half of a section seen from the muzzle, top to bottom, `[x, y]`; the other is its mirror. */
type HalfSection = readonly (readonly [number, number])[];

/** The action's crown: the deck, and the shoulders falling away from it to a ridge down each side. */
const CROWN: HalfSection = [
  [0.0185, DECK],
  [0.0205, 0.076],
  [0.0265, 0.0655],
  [0.0265, 0.0625],
];

/** The action whole: the crown, and flat walls down into the chassis. */
const ACTION: HalfSection = [...CROWN, [0.025, 0.0608], [0.025, 0.012]];

/** A regular octagon round the bore, `r` to its flats. */
const octagon = (r: number): HalfSection => {
  const f = r * Math.tan(Math.PI / 8);
  return [[f, BORE_Y + r], [r, BORE_Y + f], [r, BORE_Y - f], [f, BORE_Y - r]];
};

/** The crown of the cheek piece, a plate folded down over the stock. */
const COMB: HalfSection = [
  [0.0105, COMB_TOP],
  [0.0205, COMB_TOP - 0.0038],
  [0.0258, COMB_TOP - 0.0115],
  [0.0258, COMB_TOP - 0.0165],
];

/** A KeySlot, AI's own: a hole a stud drops into and the slot it slides along, about the middle of its row. */
const keySlot = (z: number): ProfilePoint[] => [
  [z - 0.0063, -0.0026],
  [z - 0.0026, -0.0063],
  [z + 0.0026, -0.0063],
  [z + 0.0058, -0.0034],
  [z + 0.0141, -0.0034],
  [z + 0.0155, -0.002],
  [z + 0.0155, 0.002],
  [z + 0.0141, 0.0034],
  [z + 0.0058, 0.0034],
  [z + 0.0026, 0.0063],
  [z - 0.0026, 0.0063],
  [z - 0.0063, 0.0026],
];
/** Every 20 mm down the forend, the first of them just ahead of the action. */
const KEY_PITCH = 0.0281;
const KEY_Z = 0.1967;

/** Letters in strokes on a 1 by 1.4 cell, `[x0, y0, x1, y1]` from its foot, for the action's marking. */
const GLYPHS: Record<"A" | "X" | "M" | "C", readonly (readonly [number, number, number, number])[]> = {
  A: [[0, 0, 0.5, 1.4], [1, 0, 0.5, 1.4], [0.2, 0.45, 0.8, 0.45]],
  X: [[0, 0, 1, 1.4], [0, 1.4, 1, 0]],
  M: [[0, 0, 0, 1.4], [0, 1.4, 0.5, 0.5], [0.5, 0.5, 1, 1.4], [1, 1.4, 1, 0]],
  C: [[1, 0, 0, 0], [0, 0, 0, 1.4], [0, 1.4, 1, 1.4]],
};

/** A rectangle with its corners cut, as a side profile: every machined pocket and pad on the weapon. */
function pad(z0: number, z1: number, y0: number, y1: number, cut: number): ProfilePoint[] {
  return [
    [z0 + cut, y0],
    [z1 - cut, y0],
    [z1, y0 + cut],
    [z1, y1 - cut],
    [z1 - cut, y1],
    [z0 + cut, y1],
    [z0, y1 - cut],
    [z0, y0 + cut],
  ];
}

/**
 * Builds a cel-styled Accuracy International AXMC. Local +z is the barrel axis,
 * origin at the action's centre — the same frame the other weapons are built in,
 * so the viewmodel poses any of them with the same numbers — with the bore
 * `BORE_Y` above it.
 *
 * What makes it an AX, each of them measured:
 *
 * - **A long flat action with the rail one line down it**, a port cut through
 *   the right wall and the bolt's shroud standing out behind.
 * - **A slim octagonal forend** drilled with KeySlots on six of its flats, and a
 *   barrel no thicker than a thumb out of the front of it.
 * - **The chassis**: a keel that climbs toward the muzzle, a sunk panel down each
 *   side, and a separate hand grip under the front.
 * - **The magazine**, 40 mm of it showing and no more.
 * - **The folding skeleton stock**, a hinge and a machined frame with daylight
 *   through it, a folded cheek plate on a post, a butt that winds out and a black
 *   foot under it.
 *
 * Built as the marksman rifle is — bevelled profile slabs and contoured lofts,
 * detail at its real scale, controls small and dark, machining as dark inlays —
 * see `docs/weapons.md`'s procedural-models section. Merged to one mesh per
 * colour, plus a set for the magazine and a set for the bolt, the two things
 * that have to move independently.
 */
export function buildSniper(
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
): WeaponParts {
  const root = view.joint(`${prefix}_sniper`, parent);
  const b = new WeaponBuild(mats, prefix, view, root);
  b.paint("kitBlack", KIT_BLACK, false, "polymer");
  b.paint("boltSteel", BOLT_STEEL);

  /** A section drawn from the muzzle and run along the bore: what a slab is to a side view. */
  const runWhole = (name: string, color: string, section: readonly ProfilePoint[], z0: number, z1: number, bevel: number) => {
    const across = b.pivot(`${name}Run`, 0, 0, (z0 + z1) / 2, 0);
    across.rotation.y = Math.PI / 2;
    b.slab(name, color, section, z1 - z0, bevel, 0, across);
  };
  const mirrored = (half: HalfSection) => half.map(([x, y]): ProfilePoint => [-x, y]).reverse();
  const run = (name: string, color: string, half: HalfSection, z0: number, z1: number, bevel: number) =>
    runWhole(name, color, [...half, ...mirrored(half)], z0, z1, bevel);
  /** One slab on each flank, `x` out from the middle. */
  const both = (name: string, color: string, profile: readonly ProfilePoint[], width: number, bevel: number, x: number) => {
    for (const side of [-1, 1]) b.slab(name, color, profile, width, bevel, side * x);
  };

  // --- the action: flat-sided, the port cut through its right wall ---
  run("action", BODY, ACTION, ACTION_REAR, PORT.z0, 0);
  runWhole("actionPort", BODY, [
    ...CROWN,
    [0.025, 0.0608],
    [0.025, PORT.y1],
    [-0.016, PORT.y1],
    [-0.016, PORT.y0],
    [0.025, PORT.y0],
    [0.025, 0.012],
    ...mirrored(ACTION),
  ], PORT.z0, PORT.z1, 0);
  run("actionRing", BODY, ACTION, PORT.z1, ACTION_FRONT, 0);
  run("hood", BODY, CROWN, HOOD_REAR, ACTION_REAR, 0);
  // Dark inside, or an empty port is a dent.
  b.slab("portWall", RUBBER, pad(PORT.z0, PORT.z1, PORT.y0, PORT.y1, 0.001), 0.002, 0, -0.0152);
  for (const y of [PORT.y0, PORT.y1]) {
    b.box("portEdge", RUBBER, 0.0402, 0.0014, PORT.z1 - PORT.z0, 0.0046, y, (PORT.z0 + PORT.z1) / 2);
  }
  // The rail, at a real rail's pitch and very nearly its width: the clamps of
  // the optics are what stop it going narrower.
  b.picatinny("rail", 0, DECK, HOOD_REAR + 0.0063, 49, { width: 0.034, height: RAIL_TOP - DECK, pitch: 0.014 });
  // The tang the shroud rides over, and the safety beside it. It stays under the
  // bolt: round it, the shroud would be hidden and the draw with it.
  b.slab("tang", BODY, [[-0.1696, 0.026], [-0.1032, 0.0257], [-0.0884, 0.0174], [-0.0884, 0.0123], [-0.1696, 0.0126]], 0.037, 0.002);
  b.slab("safety", RUBBER, [[-0.1264, 0.0453], [-0.1203, 0.0439], [-0.1189, 0.0288], [-0.1237, 0.0268], [-0.1264, 0.0302]], 0.004, 0.0008, 0.0205);
  b.slab("boltStop", RUBBER, pad(-0.0795, -0.0565, 0.0335, 0.0405, 0.0015), 0.004, 0.0008, -0.0255);
  // What is cut into the left wall.
  let pen = 0.1525;
  for (const c of ["A", "X", "M", "C"] as const) {
    const u = 0.0062;
    for (const [x0, y0, x1, y1] of GLYPHS[c]) {
      const [za, ya, zb, yb] = [pen - x0 * u, 0.0375 + y0 * u, pen - x1 * u, 0.0375 + y1 * u];
      const t = 0.00065 / Math.hypot(zb - za, yb - ya);
      const [nz, ny] = [(yb - ya) * t, (za - zb) * t];
      b.slab("mark", METAL, [[za + nz, ya + ny], [zb + nz, yb + ny], [zb - nz, yb - ny], [za - nz, ya - ny]], 0.001, 0, -0.0251);
    }
    pen -= 0.0092;
  }
  for (const [y, len] of [[0.0325, 0.0355], [0.0285, 0.026]] as const) {
    b.box("mark", METAL, 0.001, 0.0011, len, -0.0251, y, 0.1525 - len / 2);
  }

  // --- the forend: an octagon floating round the barrel, the deck on top ---
  run("forend", POLYMER, octagon(FOREND_R), ACTION_FRONT, FOREND_FRONT, 0.0018);
  b.slab("forendDeck", BODY, [
    [ACTION_FRONT, 0.069],
    [0.574, 0.069],
    [0.568, DECK],
    [ACTION_FRONT, DECK],
  ], 0.037, 0.0015);
  // Past the last tooth the octagon's own top flat is the highest thing there
  // is, ribbed where the real rail runs on.
  for (let i = 0; i < 11; i++) b.box("deckRib", RUBBER, 0.0215, 0.0008, 0.0077, 0, BORE_Y + FOREND_R, 0.5795 + i * 0.014);
  for (const turn of [0, 1, -1, 3, 4, 5]) {
    const flat = b.pivot("forendFlat", 0, BORE_Y, 0, 0);
    flat.rotation.z = (turn * Math.PI) / 4;
    const side = turn % 4 === 0;
    const upper = turn === 1 || turn === 3;
    for (let i = side ? 0 : 5; i < 19; i++) {
      // The accessory rail stands over these.
      if (side && i > 12 && i < 17) continue;
      b.slab("keySlot", RUBBER, keySlot(KEY_Z + i * KEY_PITCH), 0.002, 0, FOREND_R - 0.0004, flat);
    }
    if (!upper) continue;
    for (const z of [0.2049, 0.2539, 0.3028]) {
      b.slab("forendVent", RUBBER, pad(z - 0.0161, z + 0.0161, -0.0031, 0.0031, 0.0025), 0.002, 0, FOREND_R - 0.0004, flat);
    }
  }
  // An 80 mm rail with a sling cup in it, studded to each side.
  both("cupRail", POLYMER, pad(0.5619, 0.6749, 0.0283, 0.0588, 0.009), 0.006, 0.0015, 0.0315);
  for (const x of [3498, 3524, 3550, 3576, 3652]) {
    const z = x * 0.0003423 - 0.6036;
    both("cupRailGroove", RUBBER, pad(z - 0.0016, z + 0.0016, 0.0305, 0.0566, 0.0008), 0.002, 0, 0.034);
  }
  b.pin("cup", RUBBER, 0.0165, 0.0706, 0, 0.0436, 0.6328);
  for (const z of [0.5756, 0.6605]) b.pin("cupStud", RUBBER, 0.0085, 0.0706, 0, 0.0436, z);

  // --- bipod, folded forward under the barrel ---
  b.slab("bipodClamp", BODY, pad(0.601, 0.655, 0.0018, 0.0142, 0.003), 0.036, 0.002);
  foldedBipod(b, 0.0035, 0.6);

  // --- barrel: 21 mm of it, straight ---
  b.tube("barrelHole", RUBBER, 0.043, 0.043, 0.003, 0, BORE_Y, FOREND_FRONT);
  b.tube("barrel", BODY, 0.0295, 0.0295, 0.166, 0, BORE_Y, 0.775);

  // --- the chassis: a keel climbing to the front, its sides sunk panels ---
  b.slab("chassis", POLYMER, [
    [-0.0655, 0.0252], [0.2915, 0.0217], [0.3035, 0.01], [0.3001, -0.0023], [0.1135, -0.0016], [0.1036, -0.0245], [0.1084, -0.0457], [-0.0593, -0.0734], [-0.0535, -0.0238], [-0.0593, 0.0122],
  ], 0.0565, 0.002);
  both("chassisTop", POLYMER, [[-0.0655, 0.0252], [0.2915, 0.0217], [0.3028, 0.0107], [-0.0593, 0.0122]], 0.0035, 0.001, 0.0295);
  both("chassisRear", POLYMER, [[-0.0593, 0.0122], [-0.0477, 0.0121], [-0.0415, -0.0557], [-0.0422, -0.0708], [-0.0593, -0.0734], [-0.0535, -0.0238]], 0.0035, 0.001, 0.0295);
  both("chassisKeel", POLYMER, [[-0.0419, -0.055], [0.0759, -0.038], [0.1067, -0.0347], [0.1084, -0.0457], [-0.0426, -0.0707]], 0.0035, 0.001, 0.0295);
  both("chassisFront", POLYMER, [[0.0656, 0.0116], [0.1152, 0.0114], [0.1036, -0.0245], [0.1077, -0.0351], [0.0769, -0.0384]], 0.0035, 0.001, 0.0295);
  b.pin("actionScrew", RUBBER, 0.0125, 0.0632, 0, 0.0135, 0.1477);
  // The hand grip under the front, its four thumb pads down each side.
  b.slab("handGrip", POLYMER, [
    [0.1135, -0.0009], [0.3052, -0.0017], [0.2994, -0.0263], [0.1101, -0.045], [0.1036, -0.0245], [0.1067, -0.0063],
  ], 0.067, 0.0045);
  for (const [z, y] of [[0.157, -0.0271], [0.1922, -0.0238], [0.2272, -0.0209], [0.2617, -0.0179]] as const) {
    both("thumbPad", POLYMER, [
      [z - 0.0105, y - 0.0085],
      [z + 0.0105, y - 0.0065],
      [z + 0.0105, y + 0.0025],
      [z + 0.006, y + 0.0065],
      [z - 0.006, y + 0.0065],
      [z - 0.0105, y + 0.0025],
    ], 0.002, 0.0009, 0.0341);
  }

  // --- the trigger housing, the guard and the grip: one moulding ---
  b.slab("housing", POLYMER, [
    [-0.2459, 0.0126], [-0.1689, 0.0157], [-0.0587, 0.0128], [-0.0532, -0.0238], [-0.0559, -0.0426], [-0.162, -0.0422], [-0.1791, -0.0462], [-0.223, -0.046], [-0.2346, -0.035], [-0.2459, -0.0343],
  ], 0.054, 0.004);
  b.slab("guard", POLYMER, [
    [-0.0559, -0.0413], [-0.0607, -0.0741], [-0.0744, -0.0747], [-0.0771, -0.0822], [-0.0847, -0.0918], [-0.0915, -0.0949], [-0.1466, -0.0943], [-0.1586, -0.0908], [-0.1716, -0.0839], [-0.1791, -0.09],
    [-0.1809, -0.0558], [-0.1596, -0.0559], [-0.159, -0.0716], [-0.1545, -0.0806], [-0.1449, -0.0864], [-0.0936, -0.0866], [-0.086, -0.0822], [-0.0826, -0.0733], [-0.0826, -0.0411],
  ], 0.026, 0.0025);
  b.pin("housingScrew", RUBBER, 0.0115, 0.055, 0, -0.0101, -0.2346);
  b.pin("housingScrew", RUBBER, 0.0115, 0.055, 0, -0.0186, -0.0706);
  b.pin("slingCup", RUBBER, 0.0235, 0.0555, 0, -0.0102, -0.2065);
  b.pin("slingCupHole", BODY, 0.0095, 0.0562, 0, -0.0102, -0.2065);
  // The maker's roundel.
  b.pin("roundel", RUBBER, 0.024, 0.0548, 0, -0.0105, -0.1333);
  b.pin("roundelFace", POLYMER, 0.0195, 0.0554, 0, -0.0105, -0.1333);
  both("roundelMark", RUBBER, pad(-0.1381, -0.1285, -0.0118, -0.0091, 0.0005), 0.001, 0, 0.0276);
  b.slab("trigger", METAL, [
    [-0.1292, -0.0416], [-0.1162, -0.0417], [-0.1186, -0.0492], [-0.1206, -0.0578], [-0.1203, -0.068], [-0.1168, -0.0759], [-0.1121, -0.0807], [-0.1141, -0.0828], [-0.1203, -0.078], [-0.1251, -0.0697], [-0.1268, -0.0595], [-0.1264, -0.0499],
  ], 0.0095, 0.001);
  b.slab("magRelease", RUBBER, [[-0.0696, -0.072], [-0.0631, -0.072], [-0.0686, -0.1015], [-0.0734, -0.1004]], 0.015, 0.0012);

  // Straight down the front, waisted under the web of the hand, swelling to a
  // heel that is cut level.
  const gripPivot = b.pivot("gripPivot", 0, GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake);
  b.upright("grip", POLYMER, [
    spanRing(-0.1345, 0.043, -0.03, -0.0365),
    spanRing(-0.1275, 0.046, -0.0085, -0.043),
    spanRing(-0.1125, 0.0485, 0.0335, -0.0442),
    spanRing(-0.095, 0.0485, 0.0344, -0.0411),
    spanRing(-0.07, 0.0475, 0.0303, -0.0365),
    spanRing(-0.045, 0.0455, 0.0281, -0.0303),
    spanRing(-0.0325, 0.0445, 0.0293, -0.0263),
    spanRing(-0.02, 0.0435, 0.0305, -0.0259),
    spanRing(-0.0075, 0.043, 0.0296, -0.031),
    spanRing(0.005, 0.0425, 0.0286, -0.0465),
  ], gripPivot);
  // The rubber set into the back half, scored across.
  const inset: ProfilePoint[] = [
    [0.0135, -0.013],
    [0.0165, -0.022],
    [0.0075, -0.088],
    [0.0025, -0.106],
    [0.0005, -0.1195],
    [-0.0235, -0.1265],
    [-0.0305, -0.114],
    [-0.0275, -0.09],
    [-0.0185, -0.048],
    [-0.0135, -0.022],
    [-0.0185, -0.008],
  ];
  b.slab("gripInset", RUBBER, inset, 0.0494, 0.0008, 0, gripPivot);
  b.pin("gripScrew", BODY, 0.0125, 0.0502, 0, -0.1303, -0.2195);

  // --- the hinge and the folding stock ---
  b.slab("hingeCore", BODY, [[-0.2914, 0.0111], [-0.2449, 0.0115], [-0.2449, -0.0333], [-0.2914, -0.0331]], 0.04, 0.003);
  b.slab("hingeSeam", RUBBER, [[-0.2486, 0.0129], [-0.2466, 0.0129], [-0.2466, -0.035], [-0.2486, -0.035]], 0.0415, 0);
  // It folds to the RIGHT, over the bolt, so the knuckle is on that side.
  b.slab("hingeLug", BODY, [[-0.2904, 0.0131], [-0.2551, 0.013], [-0.2551, 0.0027], [-0.2904, 0.0028]], 0.026, 0.002, 0.0145);
  b.slab("hingeLug", BODY, [[-0.2904, -0.0242], [-0.2551, -0.0244], [-0.2551, -0.0346], [-0.2904, -0.0345]], 0.026, 0.002, 0.0145);
  b.pin("hingePin", BODY, 0.0225, 0.0285, 0.0145, -0.0109, -0.2726, "y");
  b.pin("foldButton", RUBBER, 0.0125, 0.006, -0.0195, -0.0109, -0.2733);
  // The frame, as four members, with the world showing between them.
  const FRAME_W = 0.034;
  b.slab("stockTop", POLYMER, [
    [-0.4564, 0.0288], [-0.3941, 0.0289], [-0.3462, 0.0037], [-0.3298, 0.0037], [-0.3222, 0.0112], [-0.2904, 0.0121], [-0.2904, -0.0341], [-0.3209, -0.0347], [-0.3298, -0.0388], [-0.3393, -0.0278], [-0.3489, -0.0045], [-0.3982, 0.0204], [-0.4564, 0.0189],
  ], FRAME_W, 0.0022);
  b.slab("stockBottom", POLYMER, [[-0.4947, -0.0367], [-0.3825, -0.0372], [-0.3695, -0.0458], [-0.3647, -0.0516], [-0.3736, -0.079], [-0.3845, -0.081], [-0.4947, -0.0805]], FRAME_W, 0.0022);
  b.slab("stockWeb", POLYMER, [[-0.3845, -0.0379], [-0.3489, -0.0038], [-0.3359, -0.0141], [-0.3469, -0.0253], [-0.3698, -0.0454], [-0.377, -0.0529]], FRAME_W, 0.0022);
  b.slab("stockWeb", POLYMER, [[-0.3739, -0.0793], [-0.3202, -0.0344], [-0.3291, -0.022], [-0.3417, -0.0312], [-0.365, -0.0516], [-0.3794, -0.0646]], FRAME_W, 0.0022);
  b.slab("stockPost", POLYMER, [[-0.4968, 0.0208], [-0.4526, 0.0206], [-0.4526, -0.0383], [-0.4968, -0.0381]], 0.03, 0.002);
  b.slab("stockRail", POLYMER, [[-0.4947, -0.0792], [-0.3852, -0.0796], [-0.3859, -0.0909], [-0.3941, -0.0919], [-0.3969, -0.0878], [-0.4119, -0.0877], [-0.4119, -0.085], [-0.4947, -0.0846]], 0.026, 0.0015);
  for (const [x0, x1] of [[475, 541], [576, 655]] as const) {
    const [z0, z1] = [x0 * 0.0003423 - 0.6036, x1 * 0.0003423 - 0.6036];
    both("stockPocket", RUBBER, pad(z0, z1, -0.061, -0.0518, 0.0035), 0.002, 0, FRAME_W / 2 - 0.0004);
  }
  b.pin("stockEye", POLYMER, 0.0225, FRAME_W + 0.001, 0, 0.0177, -0.4126);
  b.pin("stockEyeHole", RUBBER, 0.0145, FRAME_W + 0.002, 0, 0.0177, -0.4126);
  b.pin("stockPin", RUBBER, 0.0145, FRAME_W + 0.002, 0, -0.0113, -0.3393);
  for (const z of [-0.4821, -0.4547]) b.pin("stockScrew", RUBBER, 0.0105, FRAME_W + 0.0015, 0, -0.057, z);
  b.pin("stockStud", BODY, 0.0145, FRAME_W + 0.003, 0, -0.057, -0.4684);

  // The cheek piece: a plate folded down over the frame and cut away under the
  // jaw, wound up and down on a post.
  run("comb", POLYMER, COMB, -0.5228, -0.3476, 0.0015);
  b.slab("combLip", POLYMER, [
    [-0.3496, COMB_TOP - 0.0125],
    [-0.34, COMB_TOP - 0.006],
    [COMB_FRONT_Z, COMB_TOP - 0.0038],
    [-0.3352, COMB_TOP],
    [-0.3496, COMB_TOP],
  ], 0.038, 0.0015);
  both("combCheek", POLYMER, [
    [-0.5214, 0.0654], [-0.3496, 0.0674], [-0.3674, 0.0545], [-0.453, 0.0542], [-0.4598, 0.0405], [-0.4667, 0.0378], [-0.5091, 0.038], [-0.516, 0.0465], [-0.518, 0.0602],
  ], 0.005, 0.0014, 0.0233);
  b.slab("combPost", POLYMER, [[-0.4954, 0.0516], [-0.4598, 0.0515], [-0.4598, -0.0293], [-0.4954, -0.0292]], 0.032, 0.002);
  b.slab("combGap", RUBBER, [[-0.4954, -0.0292], [-0.4598, -0.0293], [-0.4598, -0.0382], [-0.4954, -0.0381]], 0.0312, 0);
  // The clamp: a cross-shaped knob on the right, a lever on the left.
  b.slab("combKnob", RUBBER, [[-0.4999, 0.0051], [-0.4598, 0.0049], [-0.4598, -0.0108], [-0.4999, -0.0107]], 0.007, 0.0015, 0.0185);
  b.slab("combKnob", RUBBER, [[-0.4845, 0.0194], [-0.4715, 0.0193], [-0.4715, -0.0238], [-0.4845, -0.0238]], 0.006, 0.0015, 0.0178);
  b.pin("combScrew", BODY, 0.0105, 0.0035, 0.0225, -0.0022, -0.4787);
  b.slab("combLever", BODY, [[-0.4865, 0.0166], [-0.4694, 0.0166], [-0.4674, 0.0104], [-0.4708, -0.017], [-0.4749, -0.0224], [-0.4831, -0.0224], [-0.4858, -0.0169], [-0.4886, 0.0105]], 0.007, 0.0018, -0.0185);

  // The foot under it, which a bag or the off hand takes.
  b.slab("foot", RUBBER, [
    [-0.5023, -0.0901], [-0.4968, -0.0846], [-0.4119, -0.085], [-0.403, -0.0912], [-0.4051, -0.1014], [-0.4318, -0.1061], [-0.4455, -0.1198], [-0.4393, -0.1369], [-0.4427, -0.1492], [-0.453, -0.1557], [-0.518, -0.1544], [-0.5242, -0.1468], [-0.5228, -0.1338], [-0.5023, -0.1332],
  ], 0.036, 0.0045);

  // The butt, wound out along its slide.
  /** A side profile on the butt, slid out with it. */
  const out = (p: readonly ProfilePoint[]): ProfilePoint[] => p.map(([z, y]) => [z - BUTT_OUT, y]);
  b.slab("buttSlide", RUBBER, pad(-0.5009 - BUTT_OUT, -0.4872, -0.0716, -0.0422, 0.002), 0.018, 0.001);
  b.slab("buttPlate", POLYMER, out([[-0.5139, 0.0209], [-0.4982, 0.0194], [-0.4982, -0.0887], [-0.503, -0.0901], [-0.503, -0.1298], [-0.5139, -0.1304]]), 0.042, 0.002);
  b.slab("buttFront", POLYMER, out([[-0.5266, 0.0394], [-0.518, 0.0387], [-0.5139, 0.0328], [-0.5139, -0.1318], [-0.5256, -0.1324]]), 0.049, 0.002);
  b.slab("buttSeam", RUBBER, out([[-0.5307, 0.0394], [-0.5262, 0.0394], [-0.5252, -0.1318], [-0.5297, -0.1372]]), 0.0475, 0);
  b.slab("buttBlock", POLYMER, out([[-0.5526, 0.0412], [-0.5303, 0.0401], [-0.5293, -0.1386], [-0.5505, -0.1392]]), 0.05, 0.002);
  both("buttWheelWell", RUBBER, out([[-0.5526, -0.0235], [-0.5399, -0.0235], [-0.5392, -0.0735], [-0.5519, -0.0735]]), 0.002, 0, 0.0246);
  for (let i = 0; i < 6; i++) {
    const y = -0.0694 + i * 0.0084;
    both("buttWheel", BODY, pad(-0.5512 - BUTT_OUT, -0.5413 - BUTT_OUT, y, y + 0.0062, 0.0012), 0.003, 0.0008, 0.0252);
  }
  // Hollowed for the shoulder, drawn out to a toe, and scored.
  const teeth: ProfilePoint[] = [];
  const hollow = [[-0.5858, -0.1449], [-0.5831, -0.1089], [-0.5796, -0.0747], [-0.5766, -0.0439], [-0.5762, -0.0131], [-0.5752, 0.0143], [-0.5721, 0.0396]] as const;
  for (let i = 0; i + 1 < hollow.length; i++) {
    const [[za, ya], [zb, yb]] = [hollow[i], hollow[i + 1]];
    for (let j = 0; j < 3; j++) {
      const t = j / 3;
      const [z, y] = [za + (zb - za) * t, ya + (yb - ya) * t];
      teeth.push([z, y], [z + 0.0014, y + 0.0014]);
    }
  }
  b.slab("buttPad", RUBBER, out([[-0.5701, 0.0416], [-0.5523, 0.0412], [-0.5502, -0.1392], [-0.5837, -0.1466], ...teeth, [-0.5721, 0.0396]]), 0.052, 0.0022);

  // Merged before the brake, the magazine, the bolt and any optic, so none of
  // their parts can end up inside the weapon's own colour groups.
  const meshes: ViewSegment[] = b.merge("sniper", root);

  // --- AI's two-chamber brake, in a joint of its own ---
  // The real bore is so close under the rail that the brake stands in a scope's
  // cone, where no real scope would show it (`WeaponParts.muzzleDevice`).
  const muzzleDevice = b.joint(`${prefix}_brake`, root);
  run("brakeClamp", KIT_BLACK, octagon(0.0248), BRAKE_REAR, 0.8961, 0.003);
  b.pin("brakeScrew", RUBBER, 0.009, 0.03, 0.0112, BORE_Y - 0.0165, 0.876);
  b.tube("brakeNeck", KIT_BLACK, 0.041, 0.041, 0.014, 0, BORE_Y, 0.902);
  // Three walls and the straps that join them: the chambers are open from side
  // to side, and the world shows through them.
  for (const [z0, z1] of [[0.907, 0.9149], [0.9269, 0.9399], [0.9526, MUZZLE_Z]] as const) {
    run("brakeWall", KIT_BLACK, octagon(0.0217), z0, z1, 0.0018);
  }
  for (const side of [-1, 1]) {
    b.box("brakeStrap", KIT_BLACK, 0.026, 0.0068, 0.05, 0, BORE_Y + side * 0.0181, 0.935);
  }
  b.tube("brakeBore", RUBBER, 0.0135, 0.0135, 0.002, 0, BORE_Y, MUZZLE_Z);
  meshes.push(...b.merge("sniperBrake", muzzleDevice));

  // --- magazine: a straight box whose floor follows the keel ---
  // One black on every finish, so all of its detail is relief. Straight, so it
  // leaves its well straight down (`WeaponParts.magDrop`, absent). Merged into a
  // joint of its own so the reload can drop it.
  const magazine = b.joint(`${prefix}_magazine`, root);
  const mag = (name: string, p: readonly ProfilePoint[], w: number, bevel: number) => b.slab(name, KIT_BLACK, p, w, bevel);
  mag("magBox", [[-0.0511, -0.0009], [0.0844, -0.0014], [0.0844, -0.11], [-0.0498, -0.1207]], 0.0385, 0);
  for (const [x0, x1] of [[0, 0.0125], [0.0405, 0.0465], [0.0835, 0.0885], [0.123, 0.1358]] as const) {
    const [z0, z1] = [-0.0518 + x0, -0.0518 + x1];
    const floor = (z: number) => -0.12 + ((z - -0.0498) * (-0.1093 - -0.12)) / (0.0851 - -0.0498);
    mag("magSpine", [[z0, 0], [z1, 0], [z1, floor(z1)], [z0, floor(z0)]], 0.043, 0.0014);
  }
  mag("magFloor", [[-0.0528, -0.1173], [0.0861, -0.1062], [0.0861, -0.1103], [0.0841, -0.112], [-0.0504, -0.1231], [-0.0528, -0.1214]], 0.0465, 0.0022);
  mag("magLip", [[-0.0422, 0.008], [0.0759, 0.0075], [0.0793, -0.0021], [-0.0457, -0.0016]], 0.029, 0.002);
  meshes.push(...b.merge("sniperMag", magazine));

  // --- the bolt, about the bore, in a joint of its own ---
  // Built on the weapon's axis at y = 0, because `ViewModel` turns this joint
  // about z to lift the handle, and hung from a fixed SEAT at the bore's height:
  // the viewmodel zeroes the joint's own transform whenever it puts the part
  // home, so an offset written on the joint itself would be wiped.
  const boltSeat = b.joint(`${prefix}_boltSeat`, root);
  boltSeat.position.y = BORE_Y;
  const bolt = b.joint(`${prefix}_bolt`, boltSeat);
  b.tube("boltBody", BOLT_STEEL, 0.0282, 0.0282, 0.152, 0, 0, -0.034);
  b.tube("boltHead", BOLT_STEEL, 0.0245, 0.0245, 0.04, 0, 0, 0.06);
  // The shroud and the cocking piece, standing in the open behind the action:
  // what the eye watches travel.
  b.tube("boltShroud", BODY, 0.0305, 0.0305, -0.1073 - -0.1672, 0, 0, (-0.1073 + -0.1672) / 2);
  b.tube("boltShroudRing", RUBBER, 0.0312, 0.0312, 0.0025, 0, 0, -0.1235);
  b.tube("boltPin", BOLT_STEEL, 0.0095, 0.0095, 0.012, 0, 0, -0.1672 - 0.004);
  // The handle, up its own pivot: out square from the bolt, then bent back.
  const handle = b.pivot("boltHandle", 0, 0, 0, 0);
  handle.rotation.z = -BOLT_REST;
  const stem = (y: number, z: number, w: number, d: number) => ({ y, z, w, d, k: 0.45 });
  b.upright("boltStem", BOLT_STEEL, [
    stem(0.008, BOLT_Z, 0.015, 0.0165),
    stem(0.05, BOLT_Z, 0.0125, 0.0145),
    stem(0.066, BOLT_Z - 0.006, 0.0115, 0.0135),
    stem(0.082, BOLT_Z - 0.0205, 0.011, 0.0125),
    stem(KNOB_R - 0.009, KNOB_Z + 0.004, 0.0105, 0.012),
  ], handle);
  b.upright("boltKnob", BOLT_STEEL, [-1.15, -0.62, 0, 0.62, 1.15].map((a) => {
    const w = 2 * KNOB_BALL * Math.cos(a);
    return { y: KNOB_R + KNOB_BALL * Math.sin(a), z: KNOB_Z, w, d: w, k: 0.586 };
  }), handle);
  meshes.push(...b.merge("sniperBolt", bolt));

  // Every colour group the WEAPON itself merged, and the optics deliberately not.
  const finish = b.takeFinish();

  const optics = buildOptics(b, MOUNT, prefix);
  meshes.push(...optics.meshes);

  return {
    root,
    muzzle: new Vector3(0, BORE_Y, MUZZLE_Z),
    // The middle of the port on the right of the action.
    ejectPort: new Vector3(0.036, BORE_Y + 0.004, (PORT.z0 + PORT.z1) / 2),
    trigger: TRIGGER,
    boltKnob: new Vector3(BOLT_DIR.x * KNOB_R, BORE_Y + BOLT_DIR.y * KNOB_R, KNOB_Z),
    grip: {
      hand: GRIP_HAND,
      elbow: GRIP_ELBOW,
      hold: onPistolGrip(GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake, TRIGGER),
    },
    support: { elbow: SUPPORT_ELBOW, hold: underHandguard(0.012, 0.215, 0.05) },
    magazine,
    // A bolt gun is loaded THROUGH its action: the bolt comes back off the
    // spent case before the magazine is changed and is run home on a fresh
    // round after it, by the same hand and on the same `bolt` joint the cycle
    // works.
    reload: { style: "bolt", action: { kind: "bolt" } },
    bolt,
    muzzleDevice,
    finish,
    sights: { kind: "fitted", assemblies: optics.sights },
    meshes,
  };
}
