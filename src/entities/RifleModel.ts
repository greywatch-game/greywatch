/**
 * RifleModel.ts — Builds the battle rifle, an FN SCAR-H measured off the maker's
 * own square-on photographs of both sides, and hangs the fittable optics off its
 * rail.
 * Returns WeaponParts: pose root, alignment landmarks (muzzle, ejection port,
 * the two grips) and the sight assemblies, of which exactly one is enabled.
 * Invariants: everything is assembled at the origin with the root at identity
 * and merged before it is moved — see `weaponKit.ts`, which owns that contract
 * along with the primitives this is written in. The optics are `optics.ts`'s,
 * shared with the rest of the kit rather than duplicated here.
 * Never: a height or a length authored by eye. The photographs were scaled off
 * their own rail slots (10 mm apart), and what a rifle drawn from memory gets
 * wrong is depth: a lower, a guard and a magazine hung too far under the bore
 * (`docs/weapons.md`, "The battle rifle").
 */
import { Vector3 } from "../math";
import type { CelMaterialFactory } from "../shaders/CelShader";
import type { ProfilePoint } from "./facet";
import { buildOptics, ironSightFloor, type OpticMount } from "./optics";
import {
  onPistolGrip,
  onForegrip,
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

/** The bare steel in the black hardware: a shade up from `KIT_BLACK`, or it is not seen on it. */
const STEEL = "#33363d";

/** Top face of the receiver's rail — what every sight base stands on. */
const RAIL_TOP = 0.084;

/** The flat the rail stands on. */
const DECK = 0.0775;

/**
 * Height of the bore above the origin, 48 mm under the rail: a SCAR's barrel
 * comes out of the bottom half of the upper, with the gas piston over it.
 */
const BORE_Y = 0.0165;

/** Where the upper receiver sits down on the lower, and there is a dark seam between them. */
const SPLIT = 0.0004;

/** The upper's back face, and its nose: one extrusion from the stock's hinge to the front sight. */
const UPPER_REAR = -0.2343;
const NOSE = 0.5205;

/** The handguard: bolted under the upper, its front a hair ahead of the nose and its back short of the lower. */
const GUARD_FRONT = 0.5345;
const GUARD_FULL = 0.1752;
const GUARD_REAR = 0.1141;

/** The windows in the upper's nose that the gas regulator is turned through. */
const WINDOW = { z0: 0.4015, z1: 0.4625, y0: 0.037, y1: 0.065 } as const;

const MUZZLE_Z = 0.7428;

/**
 * Where the rifle offers its rail. The iron stations are as far apart as the
 * receiver allows: the sight radius is what makes irons shootable. The rail ends
 * with the receiver at 0.52, short of the longest in the kit, and says so
 * (`reach`), which carries every optic a few millimetres lower.
 */
const MOUNT: OpticMount = {
  railTop: RAIL_TOP,
  mountZ: 0.02,
  ironRearZ: -0.2,
  ironFrontZ: 0.49,
  reach: 0.501,
};

/**
 * The cheek piece's crown at its front, falling away behind it as the real one
 * does. The eye behind the irons is over the butt, so the crown stands in the one
 * part of the picture there is no looking round: `ironSightFloor`, less a few
 * millimetres of daylight, is the ceiling the photograph's height is held to.
 */
const COMB_FRONT_Z = -0.2648;
const COMB_TOP = Math.min(0.0746, ironSightFloor(MOUNT, COMB_FRONT_Z) - 0.006);

/** The middle of the trigger's face, where the firing finger's pad lies. */
const TRIGGER = new Vector3(0, -0.0808, -0.101);
/** The grip's pivot: under the web of the hand, a finger's breadth over the trigger. */
const GRIP_AT = { y: -0.0715, z: -0.1661, rake: 0.3 } as const;
/** The vertical grip under the handguard, where the maker has it. It stands square, so it has no rake. */
const FOREGRIP_AT = { y: -0.0261, z: 0.3811 } as const;
/** The firing hand, which a reload turns the weapon about, and each arm's elbow, in rifle-local units. */
const GRIP_HAND = new Vector3(0.02, -0.129, -0.174);
const GRIP_ELBOW = new Vector3(0.26, -0.529, -0.549);
const SUPPORT_ELBOW = new Vector3(-0.3, -0.5, 0.06);

/** One half of a section seen from the muzzle, top to bottom, `[x, y]`; the other is its mirror. */
type HalfSection = readonly (readonly [number, number])[];

/** The upper's crown: the deck, a groove's worth of neck under it, and the flat the charging slot is cut in. */
const CROWN: HalfSection = [
  [0.0185, DECK],
  [0.0205, 0.0755],
  [0.0205, 0.0695],
  [0.0235, 0.0672],
];

/**
 * The upper whole. Under the crown it is not flat: it swells over the bolt
 * carrier, and that swell is one long highlight down the side of a SCAR.
 */
const UPPER: HalfSection = [
  ...CROWN,
  [0.0235, 0.0505],
  [0.0279, 0.0452],
  [0.0302, 0.0378],
  [0.0307, 0.0285],
  [0.0307, SPLIT],
];

/** The same with the regulator's window cut through the wall. */
const UPPER_WINDOW: HalfSection = [
  ...CROWN,
  [0.0235, WINDOW.y1],
  [0.012, WINDOW.y1],
  [0.012, WINDOW.y0],
  [0.0303, WINDOW.y0],
  [0.0307, 0.0285],
  [0.0307, SPLIT],
];

/** The handguard: flat sides, and a chamfer under each of them as deep as it is wide. */
const GUARD: HalfSection = [
  [0.0305, 0.0285],
  [0.0326, 0.0268],
  [0.0326, -0.0007],
  [0.0215, -0.0185],
];

/** The cheek piece's crown from the butt to the hinge, `[z, y]`, and its foot, a step out from the tube. */
const CROWN_LINE: readonly ProfilePoint[] = [
  [-0.4545, 0.0456], [-0.4504, 0.0487], [-0.4275, 0.055], [-0.4046, 0.0596], [-0.3614, 0.0639], [-0.3156, 0.068], [-0.2851, 0.0733], [COMB_FRONT_Z, COMB_TOP], [-0.2617, COMB_TOP - 0.004],
];
const COMB_FLOOR = 0.0037;

/** M-LOK, whose slots are 32 mm by 7 at 40 mm apart: what the photograph's scale was checked against. */
const SLOT = { half: 0.0225, tall: 0.0049, pitch: 0.056 } as const;
const SLOT_Z = 0.5017;

/** Letters in strokes on a 1 by 1.4 cell, `[x0, y0, x1, y1]` from its foot, for the receiver's marking. */
const GLYPHS: Record<"S" | "C" | "A" | "R" | "H" | "-", readonly (readonly [number, number, number, number])[]> = {
  S: [[1, 1.4, 0, 1.4], [0, 1.4, 0, 0.7], [0, 0.7, 1, 0.7], [1, 0.7, 1, 0], [1, 0, 0, 0]],
  C: [[1, 0, 0, 0], [0, 0, 0, 1.4], [0, 1.4, 1, 1.4]],
  A: [[0, 0, 0.5, 1.4], [1, 0, 0.5, 1.4], [0.2, 0.45, 0.8, 0.45]],
  R: [[0, 0, 0, 1.4], [0, 1.4, 1, 1.4], [1, 1.4, 1, 0.7], [1, 0.7, 0, 0.7], [0.4, 0.7, 1, 0]],
  H: [[0, 0, 0, 1.4], [1, 0, 1, 1.4], [0, 0.7, 1, 0.7]],
  "-": [[0.15, 0.7, 0.85, 0.7]],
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
 * Builds a cel-styled FN SCAR-H. Local +z is the barrel axis, origin at the
 * receiver's centre, the bore `BORE_Y` above it.
 *
 * What makes it a SCAR, each of it measured:
 *
 * - **One long upper**, the same section from the stock to the front sight: a
 *   rail, a flat with the charging slot in it, and the swell over the carrier.
 * - **A handguard bolted under its front half**, slotted down the sides and
 *   the chamfers, whose back end sweeps down out of the receiver's way.
 * - **A SHALLOW polymer lower**, waisted at the front, its floor running down to
 *   the rear with the magazine's own.
 * - **Black hardware on it**: two swept clamps a side, the charging handles, the
 *   magazine and bolt releases.
 * - **The stock**, a fat cheek piece on a tube that slides, and a butt cut away
 *   underneath with ribs down the slope.
 *
 * All of it is static but the magazine, so the parts are merged down to one mesh
 * per colour once built: one clean border per colour group instead of a black
 * shell round every screw. Built from bevelled profile slabs, sections run along
 * the bore and contoured lofts — see `docs/weapons.md`'s procedural-models
 * section, which is the design language the rest of the kit follows.
 */
export function buildRifle(
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
): WeaponParts {
  const root = view.joint(`${prefix}_rifle`, parent);
  const b = new WeaponBuild(mats, prefix, view, root);
  b.paint("kitBlack", KIT_BLACK, false, "polymer");
  // Its bolts and its carrier are steel on every finish too: painted with the
  // receiver, each is a white dot on a white rifle.
  b.paint("kitSteel", STEEL, false, "polymer");

  /** A section drawn from the muzzle and run along the bore: what a slab is to a side view. */
  const run = (name: string, color: string, half: HalfSection, z0: number, z1: number, bevel: number) => {
    const across = b.pivot(`${name}Run`, 0, 0, (z0 + z1) / 2, 0);
    across.rotation.y = Math.PI / 2;
    const left = half.map(([x, y]): ProfilePoint => [-x, y]).reverse();
    b.slab(name, color, [...half, ...left], z1 - z0, bevel, 0, across);
  };
  /** One slab on each flank, `x` out from the middle. */
  const both = (name: string, color: string, profile: readonly ProfilePoint[], width: number, bevel: number, x: number) => {
    for (const side of [-1, 1]) b.slab(name, color, profile, width, bevel, side * x);
  };
  /** Screw heads through both flanks, standing `half` out from the middle. */
  const screws = (color: string, dia: number, half: number, at: readonly ProfilePoint[]) => {
    for (const [z, y] of at) b.pin("screw", color, dia, half * 2, 0, y, z);
  };

  // --- upper receiver ---
  run("upper", BODY, UPPER, UPPER_REAR, WINDOW.z0, 0);
  run("upperWindow", BODY, UPPER_WINDOW, WINDOW.z0, WINDOW.z1, 0);
  run("upperFront", BODY, UPPER, WINDOW.z1, NOSE, 0);
  // The nose leans back over the barrel, narrow above the swell and wide below.
  b.slab("nose", BODY, [[NOSE, 0.03], [NOSE, 0.0768], [0.5222, 0.0755], [0.5299, 0.0553], [0.5327, 0.0446], [0.5327, 0.03]], 0.047, 0.0008);
  b.slab("noseSwell", BODY, [[NOSE, 0.0268], [NOSE, 0.0455], [0.5317, 0.0445], [0.5332, 0.0395], [0.5337, 0.0268]], 0.059, 0.0015);
  // The rail, at a real rail's pitch and very nearly its width: the clamps of
  // the optics are what stop it going narrower.
  b.picatinny("topRail", 0, DECK, UPPER_REAR + 0.0063, 54, { width: 0.034, height: RAIL_TOP - DECK, pitch: 0.014 });
  // Seen through the windows: the gas block, its regulator and the dark round them.
  run("windowDark", RUBBER, [[0.0125, 0.066], [0.0125, 0.0365]], WINDOW.z0 - 0.001, WINDOW.z1 + 0.001, 0);
  b.box("gasBlock", KIT_BLACK, 0.042, 0.0235, 0.0285, 0, 0.0515, 0.4173);
  b.pin("regulator", STEEL, 0.0065, 0.0435, 0, 0.0505, 0.4198);

  // The charging slot, open down both sides with the carrier lying in it, and a
  // handle standing out of the front of each.
  both("chSlot", RUBBER, [
    [0.1574, 0.0599], [-0.0397, 0.0599], [-0.0415, 0.0622], [-0.0491, 0.0622], [-0.0512, 0.0591], [-0.0512, 0.0522], [-0.0486, 0.0487], [-0.042, 0.0487], [-0.0395, 0.051], [0.1574, 0.051], [0.1599, 0.054], [0.1599, 0.0568],
  ], 0.002, 0, 0.0232);
  both("chCarrier", STEEL, pad(-0.0364, 0.0943, 0.0525, 0.0581, 0.0008), 0.002, 0, 0.0236);
  for (const side of [-1, 1]) {
    b.pin("chNeck", KIT_BLACK, 0.0115, 0.022, side * 0.034, 0.0525, 0.1543);
    b.pin("chKnob", KIT_BLACK, 0.0175, 0.016, side * 0.052, 0.0525, 0.1543);
    b.pin("chKnobEnd", RUBBER, 0.0095, 0.0165, side * 0.0522, 0.0525, 0.1543);
  }

  // The swept clamps that hold the barrel and the gas block, two a side.
  both("clampFront", KIT_BLACK, [
    [0.5236, 0.0591], [0.518, 0.0662], [0.5083, 0.0693], [0.4714, 0.0693], [0.4658, 0.0655], [0.4646, 0.0583], [0.4676, 0.0517], [0.4727, 0.0497], [0.5007, 0.0502], [0.5185, 0.054],
  ], 0.008, 0.003, 0.0265);
  screws(STEEL, 0.0095, 0.0312, [[0.4956, 0.0586], [0.4752, 0.0586]]);
  both("clampRear", KIT_BLACK, [
    [0.1569, 0.0171], [0.1508, 0.0238], [0.1391, 0.0273], [0.0907, 0.0278], [0.0836, 0.0243], [0.0816, 0.0171], [0.0841, 0.0095], [0.0912, 0.007], [0.1345, 0.0075], [0.1508, 0.0115],
  ], 0.008, 0.003, 0.0333);
  screws(STEEL, 0.0095, 0.038, [[0.1268, 0.0171], [0.1101, 0.0171], [0.0933, 0.0171]]);
  screws(RUBBER, 0.0108, 0.0242, [[0.3537, 0.0604], [0.3384, 0.0604]]);
  screws(RUBBER, 0.0108, 0.0315, [[-0.0842, 0.021], [-0.1933, 0.021], [-0.2114, 0.0174], [-0.2269, 0.0174]]);
  // The left wall's own screw, where the right one has its deflector.
  b.pin("screw", RUBBER, 0.0108, 0.004, -0.0298, 0.021, 0.0188);
  // The maker's roundel.
  b.pin("roundel", RUBBER, 0.0185, 0.0624, 0, 0.0146, -0.1381);
  b.pin("roundelFace", BODY, 0.0148, 0.0632, 0, 0.0146, -0.1381);
  b.box("roundelMark", RUBBER, 0.064, 0.0016, 0.0075, 0, 0.0146, -0.1381);
  // What is cut into the left wall: the model, and two lines of small print.
  let pen = -0.0613;
  for (const c of ["S", "C", "A", "R", "-", "H"] as const) {
    const u = 0.0052;
    for (const [x0, y0, x1, y1] of GLYPHS[c]) {
      const [za, ya, zb, yb] = [pen - x0 * u, 0.0575 + y0 * u, pen - x1 * u, 0.0575 + y1 * u];
      const t = 0.00055 / Math.hypot(zb - za, yb - ya);
      const [nz, ny] = [(yb - ya) * t, (za - zb) * t];
      b.slab("mark", METAL, [[za + nz, ya + ny], [zb + nz, yb + ny], [zb - nz, yb - ny], [za - nz, ya - ny]], 0.001, 0, -0.0236);
    }
    pen -= 0.0076;
  }
  for (const [z, len] of [[-0.0613, 0.024], [-0.1651, 0.0265]] as const) {
    b.box("mark", METAL, 0.001, 0.0011, len, -0.0236, 0.0538, z - len / 2);
  }

  // The right wall: the port with the bolt in it, and the deflector behind.
  b.slab("ejectPort", RUBBER, pad(-0.0496, 0.0837, 0.0073, 0.0279, 0.002), 0.002, 0, 0.0304);
  b.slab("boltInPort", STEEL, pad(-0.0299, 0.0724, 0.0091, 0.0246, 0.0015), 0.002, 0.0006, 0.0308);
  b.slab("boltGroove", RUBBER, pad(-0.0258, 0.0688, 0.0114, 0.022, 0.0015), 0.002, 0, 0.0312);
  b.pin("boltPin", RUBBER, 0.0055, 0.004, 0.0302, 0.0202, -0.0374);
  b.slab("deflector", KIT_BLACK, [
    [-0.0971, 0.0173], [-0.0909, 0.023], [-0.0754, 0.0266], [-0.0537, 0.029], [-0.0483, 0.0153], [-0.0496, 0.0073], [-0.0656, 0.0049], [-0.0754, 0.0101], [-0.0909, 0.0124],
  ], 0.009, 0.0028, 0.0335);

  // --- handguard ---
  run("handguard", BODY, GUARD, GUARD_FULL, GUARD_FRONT, 0.0015);
  // Its back end: the chamfered floor runs on, and the side sweeps down to it.
  run("guardTail", BODY, [[0.0326, 0.0019], [0.0326, -0.0007], [0.0215, -0.0185]], GUARD_REAR, GUARD_FULL + 0.001, 0.0015);
  both("guardSweep", BODY, [[0.1757, 0.0271], [0.1691, 0.0222], [0.1574, 0.009], [0.1467, 0.0032], [0.1141, 0.0016], [0.1141, -0.0007], [0.1757, -0.0007]], 0.004, 0.0012, 0.0306);
  // The hollow the barrel comes out of.
  run("guardMouth", RUBBER, [[0.0195, 0.0315], [0.0265, 0.0245], [0.0265, 0.0005], [0.0175, -0.0135]], GUARD_FRONT - 0.002, GUARD_FRONT + 0.0006, 0);
  for (let i = 0; i < 5; i++) {
    const z = SLOT_Z - i * SLOT.pitch;
    both("guardSlot", RUBBER, pad(z - SLOT.half, z + SLOT.half, 0.0115 - SLOT.tall, 0.0115 + SLOT.tall, 0.0022), 0.002, 0, 0.0321);
  }
  // The same slots down the two chamfers, each in the frame of its own flat.
  const [[xTop, yTop], [xFoot, yFoot]] = GUARD.slice(2);
  const tilt = Math.atan2(xTop - xFoot, yTop - yFoot);
  for (const side of [-1, 1]) {
    const flat = b.pivot("guardFlat", side * (xTop + xFoot) / 2, (yTop + yFoot) / 2, 0, 0);
    flat.rotation.z = -side * tilt;
    for (let i = 0; i < 6; i++) {
      const z = SLOT_Z - 0.001 - i * SLOT.pitch;
      b.slab("guardSlot", RUBBER, pad(z - SLOT.half, z + SLOT.half, -0.0044, 0.0044, 0.0022), 0.002, 0, -side * 0.0004, flat);
    }
  }
  // The sling cup in the last pair of slots.
  both("slingCup", KIT_BLACK, [
    [0.2443, 0.0115], [0.2423, 0.0171], [0.2337, 0.0187], [0.2265, 0.0217], [0.2159, 0.0217], [0.2082, 0.0187], [0.1986, 0.0171], [0.1965, 0.0115], [0.1986, 0.0054], [0.2082, 0.0044], [0.2159, 0.0009], [0.2265, 0.0009], [0.2337, 0.0044], [0.2423, 0.0054],
  ], 0.007, 0.002, 0.0345);
  b.pin("slingCupHole", RUBBER, 0.0135, 0.0768, 0, 0.0113, 0.2209);
  screws(STEEL, 0.0075, 0.0383, [[0.2362, 0.0113], [0.2067, 0.0113]]);

  // --- barrel and brake: both black, whatever the rifle is painted ---
  b.tube("barrel", KIT_BLACK, 0.0226, 0.0226, 0.112, 0, BORE_Y, 0.579);
  b.tube("barrelCollar", KIT_BLACK, 0.0262, 0.0262, 0.0148, 0, BORE_Y, 0.6357);
  b.tube("brakeBody", KIT_BLACK, 0.029, 0.029, 0.0534, 0, BORE_Y, 0.6703);
  for (const z of [0.6711, 0.6675, 0.6639]) b.tube("brakeRing", RUBBER, 0.0297, 0.0297, 0.0014, 0, BORE_Y, z);
  // Two chambers open from side to side: a wall between them, a nose, and the
  // straps that join them.
  const wall: HalfSection = [[0.0062, BORE_Y + 0.0148], [0.0148, BORE_Y + 0.0062], [0.0148, BORE_Y - 0.0062], [0.0062, BORE_Y - 0.0148]];
  run("brakeWall", KIT_BLACK, wall, 0.713, 0.7232, 0);
  run("brakeNose", KIT_BLACK, wall, 0.7359, MUZZLE_Z, 0.0016);
  for (const side of [-1, 1]) {
    b.box("brakeStrap", KIT_BLACK, 0.0165, 0.0046, 0.0412, 0, BORE_Y + side * 0.0124, 0.7166);
  }
  b.tube("brakeBore", RUBBER, 0.0125, 0.0125, 0.002, 0, BORE_Y, MUZZLE_Z);

  // --- lower receiver ---
  b.slab("seam", RUBBER, [[0.1035, -0.0042], [0.1035, 0.0024], [-0.2343, 0.0024], [-0.2343, -0.0042]], 0.0515, 0);
  b.slab("lower", POLYMER, [
    [0.1045, -0.0012], [0.105, -0.0113], [0.1027, -0.0197], [0.0951, -0.0251], [0.0849, -0.0261], [0.0785, -0.0312], [0.0755, -0.0388], [0.0755, -0.0591], [0.0798, -0.0719], [0.0803, -0.082], [0.0773, -0.0841],
    [-0.0448, -0.1054], [-0.0484, -0.1024], [-0.0484, -0.0612], [-0.133, -0.0612], [-0.1796, -0.063], [-0.189, -0.0528], [-0.2101, -0.0393], [-0.2343, -0.0447], [-0.2358, -0.0012],
  ], 0.0545, 0.003);
  // The well's mouth stands proud, down the slope and up the front edge.
  b.slab("wellLip", POLYMER, [[0.0798, -0.0724], [0.0803, -0.082], [0.0773, -0.0841], [-0.0448, -0.1054], [-0.0456, -0.0983], [0.075, -0.0769]], 0.0585, 0.002);
  b.slab("wellFront", POLYMER, [[0.0849, -0.0261], [0.0785, -0.0312], [0.0755, -0.0388], [0.0755, -0.0591], [0.0798, -0.0724], [0.0734, -0.0749], [0.0699, -0.0591], [0.0699, -0.0363], [0.0755, -0.0271]], 0.0585, 0.002);
  b.pin("pivotPin", RUBBER, 0.0092, 0.0558, 0, -0.0152, 0.093);
  b.slab("guard", POLYMER, [
    [-0.0435, -0.1049], [-0.0517, -0.1067], [-0.1346, -0.1075], [-0.1346, -0.0612], [-0.1244, -0.0612], [-0.1239, -0.0947], [-0.1173, -0.1016], [-0.0562, -0.1016], [-0.0496, -0.0963], [-0.0484, -0.0871], [-0.0435, -0.0871],
  ], 0.031, 0.0025);
  // Hollow along its face where the finger lies, hooked at the tip.
  b.slab("trigger", METAL, [
    [-0.0847, -0.0604], [-0.0944, -0.0645], [-0.1, -0.0719], [-0.102, -0.0825], [-0.1007, -0.0922], [-0.0969, -0.1003], [-0.1, -0.1016], [-0.1051, -0.0958], [-0.1091, -0.0833], [-0.1109, -0.0724], [-0.1114, -0.0604],
  ], 0.0095, 0.001);
  // The magazine release in its fence, on both sides.
  both("releaseFence", POLYMER, pad(-0.0685, -0.0339, -0.0281, -0.0215, 0.0015), 0.0055, 0.0012, 0.029);
  both("releaseFence", POLYMER, pad(-0.0685, -0.0339, -0.0571, -0.0508, 0.0015), 0.0055, 0.0012, 0.029);
  both("magRelease", KIT_BLACK, [
    [-0.0374, -0.0337], [-0.0435, -0.0302], [-0.0562, -0.0312], [-0.0664, -0.0393], [-0.0669, -0.0464], [-0.0618, -0.0497], [-0.0461, -0.0485], [-0.0374, -0.0434],
  ], 0.006, 0.0015, 0.0295);
  b.slab("magReleaseBar", KIT_BLACK, pad(-0.0384, -0.0049, -0.0434, -0.0345, 0.003), 0.003, 0.0008, -0.028);
  // The bolt release: a ribbed paddle standing up over the split on the left,
  // which the heel of the support hand drops the bolt with, and a long lever on
  // the right.
  b.slab("boltCatch", KIT_BLACK, [
    [-0.0468, 0.0146], [-0.0496, 0.0197], [-0.0537, 0.0212], [-0.0578, 0.0197], [-0.0601, 0.0146], [-0.0596, 0.007], [-0.0568, 0.0014], [-0.0501, 0.0014], [-0.0473, 0.007],
  ], 0.006, 0.0015, -0.034);
  for (let i = 0; i < 5; i++) b.box("catchRib", RUBBER, 0.0008, 0.0014, 0.0105, -0.0372, 0.0042 + i * 0.0032, -0.0534);
  b.slab("catchStem", KIT_BLACK, pad(-0.0585, -0.0461, -0.0235, 0.0024, 0.0015), 0.007, 0.001, -0.0305);
  b.slab("boltLever", KIT_BLACK, [
    [-0.0997, -0.0209], [-0.0852, -0.0214], [-0.0677, -0.0163], [-0.0535, -0.0142], [-0.0408, -0.0142], [-0.0408, -0.0199], [-0.0522, -0.0194], [-0.0666, -0.0219], [-0.0837, -0.0276], [-0.0992, -0.0266],
  ], 0.006, 0.0012, 0.0298);
  // The selector, a disc with a lever trailing back from it on both flanks.
  b.pin("selDisc", KIT_BLACK, 0.0198, 0.0605, 0, -0.0299, -0.1338);
  both("selLever", KIT_BLACK, [[-0.1351, -0.0235], [-0.1473, -0.0312], [-0.1631, -0.0322], [-0.1646, -0.0347], [-0.1631, -0.0378], [-0.1465, -0.0388], [-0.1351, -0.0393]], 0.0045, 0.001, 0.0292);
  b.pin("selScrew", STEEL, 0.0085, 0.0618, 0, -0.0304, -0.1346);
  screws(RUBBER, 0.0112, 0.0278, [[-0.1066, -0.0502], [-0.1534, -0.0126], [-0.069, -0.033]]);
  for (const [z, y] of [[-0.1208, -0.0157], [-0.1152, -0.0296]] as const) b.box("mark", METAL, 0.001, 0.0062, 0.0022, -0.0274, y, z);

  // --- grip: FN's, waisted under the web, a beavertail over it, and a panel of
  // stipple down each side ---
  const gripPivot = b.pivot("gripPivot", 0, GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake);
  b.upright("grip", POLYMER, [
    spanRing(-0.1318, 0.044, -0.028, -0.0355),
    spanRing(-0.1255, 0.0475, 0.0085, -0.0378),
    spanRing(-0.121, 0.0495, 0.0372, -0.0382),
    spanRing(-0.112, 0.049, 0.0334, -0.0386),
    spanRing(-0.09, 0.0475, 0.0314, -0.0379),
    spanRing(-0.07, 0.046, 0.0295, -0.0363),
    spanRing(-0.05, 0.0445, 0.0284, -0.033),
    spanRing(-0.04, 0.0435, 0.029, -0.0303),
    spanRing(-0.03, 0.043, 0.0328, -0.0274),
    spanRing(-0.02, 0.0425, 0.0395, -0.0268),
    spanRing(-0.006, 0.042, 0.0352, -0.0325),
    spanRing(0.009, 0.041, 0.0303, -0.0456),
    spanRing(0.0195, 0.038, 0.027, -0.0555),
  ], gripPivot);
  b.slab("gripPanel", RUBBER, [
    [0.003, -0.0385],
    [-0.0165, -0.038],
    [-0.0215, -0.0531],
    [-0.0245, -0.0776],
    [-0.0235, -0.1167],
    [-0.0193, -0.1205],
    [0.0194, -0.1165],
    [0.0225, -0.1105],
    [0.0123, -0.0551],
  ], 0.0502, 0.0008, 0, gripPivot);

  // --- the vertical grip, clamped in the third slot ---
  const foregripPivot = b.pivot("foregripPivot", 0, FOREGRIP_AT.y, FOREGRIP_AT.z, 0);
  b.upright("foregrip", POLYMER, [
    spanRing(-0.0995, 0.037, 0.0246, -0.0326),
    spanRing(-0.095, 0.039, 0.0267, -0.0337),
    spanRing(-0.065, 0.038, 0.0295, -0.0316),
    spanRing(-0.035, 0.0365, 0.0323, -0.0292),
    spanRing(-0.02, 0.036, 0.0333, -0.0274),
    spanRing(-0.0075, 0.0375, 0.037, -0.0286),
    spanRing(-0.0015, 0.0425, 0.0413, -0.0345),
    spanRing(0.006, 0.0425, 0.0445, -0.0356),
    spanRing(0.0098, 0.0415, 0.042, -0.0335),
  ], foregripPivot);
  b.slab("foregripPanel", RUBBER, [
    [0.0153, -0.0369], [-0.0153, -0.0343], [-0.0209, -0.0915], [0.0203, -0.0928], [0.0203, -0.0559],
  ], 0.0396, 0.0008, 0, foregripPivot);

  // --- the stock: a hinge, a tube that slides, a cheek piece over it ---
  b.slab("backPlate", KIT_BLACK, [[-0.2343, 0.0741], [-0.2421, 0.0741], [-0.2421, -0.0452], [-0.2343, -0.0452]], 0.056, 0.0015);
  b.slab("endCap", BODY, [[-0.235, 0.0817], [-0.2373, 0.0838], [-0.2546, 0.0838], [-0.2599, 0.0802], [-0.2605, 0.0741], [-0.235, 0.0731]], 0.034, 0.002);
  b.pin("slingRing", KIT_BLACK, 0.019, 0.0655, 0, 0.0588, -0.2274);
  b.pin("slingRingHole", RUBBER, 0.0118, 0.0663, 0, 0.0588, -0.2274);
  b.slab("hingeStrip", POLYMER, [[-0.2419, 0.0731], [-0.2566, 0.0736], [-0.2571, 0.0527], [-0.2663, 0.0502], [-0.2724, -0.021], [-0.2734, -0.0452], [-0.2419, -0.0452]], 0.051, 0.002);
  both("hingeLatch", POLYMER, [[-0.2551, 0.0502], [-0.2663, 0.0502], [-0.2724, -0.0205], [-0.2536, -0.0248]], 0.005, 0.0014, 0.027);
  both("hingeSlot", RUBBER, [[-0.2566, 0.0095], [-0.2632, 0.009], [-0.2643, -0.0019], [-0.2577, -0.0012]], 0.002, 0, 0.0292);
  both("hingeSlot", RUBBER, [[-0.2582, -0.0083], [-0.265, -0.009], [-0.266, -0.02], [-0.2592, -0.0195]], 0.002, 0, 0.0292);
  b.slab("stockTube", POLYMER, [[-0.2658, 0.0222], [-0.4352, 0.0222], [-0.4352, 0.0032], [-0.4265, -0.0413], [-0.4224, -0.0457], [-0.2658, -0.0452]], 0.0485, 0.004);
  // The cheek piece falls away to the rear, so it is a loft laid along the bore:
  // a section at each change of the crown's slope, its two top corners cut back.
  b.slab("combGap", RUBBER, [[-0.2561, 0.0731], [-0.2653, 0.0731], [-0.2683, 0.0497], [-0.2561, 0.0497]], 0.04, 0);
  const lying = b.pivot("combLoft", 0, 0, 0, Math.PI / 2);
  b.upright("comb", POLYMER, CROWN_LINE.map(([z, top]) => {
    return { y: z, w: 0.0555, d: top - COMB_FLOOR, z: -(top + COMB_FLOOR) / 2, k: 0.05, kn: 0.5 };
  }), lying);
  both("combBoss", POLYMER, [[-0.2686, 0.0527], [-0.2749, 0.0609], [-0.3182, 0.0609], [-0.3238, 0.0553], [-0.3238, 0.0273], [-0.3187, 0.0182], [-0.2813, 0.0166], [-0.2724, 0.0222]], 0.004, 0.0015, 0.0285);
  both("combButton", KIT_BLACK, pad(-0.2999, -0.277, 0.024, 0.0474, 0.004), 0.004, 0.0012, 0.031);
  both("combGrip", RUBBER, [[-0.2729, 0.009], [-0.2831, 0.0085], [-0.2889, 0.0024], [-0.2902, -0.0045], [-0.2882, -0.0121], [-0.2821, -0.0179], [-0.2739, -0.019]], 0.002, 0.0005, 0.0244);
  b.pin("combPin", RUBBER, 0.0126, 0.0562, 0, 0.0141, -0.4306);
  b.pin("combPinFace", POLYMER, 0.0102, 0.057, 0, 0.0141, -0.4306);
  b.slab("innerTube", POLYMER, [[-0.4224, 0.0388], [-0.5038, 0.0388], [-0.5038, -0.0408], [-0.4224, -0.0408]], 0.0405, 0.003);
  // The butt: cut away underneath, open where a sling goes through the top of it.
  b.slab("butt", POLYMER, [
    [-0.4962, 0.0291], [-0.561, 0.0291], [-0.561, -0.1545], [-0.5501, -0.1537], [-0.5374, -0.1469], [-0.5298, -0.1344], [-0.4845, -0.0515], [-0.4809, -0.0452], [-0.4743, -0.0408], [-0.488, -0.0159],
  ], 0.0455, 0.0035);
  b.slab("buttTop", POLYMER, [[-0.4992, 0.039], [-0.5038, 0.0421], [-0.561, 0.0421], [-0.561, 0.0375], [-0.4997, 0.0372]], 0.0405, 0.002);
  b.slab("buttTop", POLYMER, [[-0.4962, 0.038], [-0.5084, 0.038], [-0.5084, 0.0283], [-0.4952, 0.0283]], 0.0405, 0.002);
  b.slab("buttTop", POLYMER, [[-0.5575, 0.038], [-0.561, 0.038], [-0.561, 0.0283], [-0.5575, 0.0283]], 0.0405, 0);
  b.pin("buttCup", RUBBER, 0.0155, 0.0472, 0, 0.0159, -0.5348);
  b.pin("buttCupHole", KIT_BLACK, 0.0105, 0.048, 0, 0.0159, -0.5348);
  both("buttFence", POLYMER, [[-0.5114, -0.0047], [-0.5598, -0.0047], [-0.5598, -0.0088], [-0.5181, -0.0088], [-0.5165, -0.0363], [-0.514, -0.0452], [-0.5038, -0.0419], [-0.5023, -0.0337]], 0.005, 0.0014, 0.0245);
  both("buttButton", KIT_BLACK, [[-0.517, -0.0088], [-0.5521, -0.0083], [-0.5521, -0.0337], [-0.545, -0.0358], [-0.517, -0.0342]], 0.004, 0.0012, 0.0243);
  b.pin("buttScrew", RUBBER, 0.0108, 0.0468, 0, -0.0533, -0.5575);
  for (let i = 0; i < 8; i++) {
    const [z, y] = [-0.4878 - i * 0.0061, -0.0538 - i * 0.0112];
    b.slab("buttRib", POLYMER, pad(z - 0.0062, z + 0.0056, y - 0.0025, y + 0.0025, 0.002), 0.0467, 0.0005);
  }
  // Deeper at the heel than at the toe, and toothed where the shoulder is.
  const teeth: ProfilePoint[] = [];
  for (let i = 0; i <= 17; i++) {
    const t = i / 17;
    const [z, y] = [-0.586 - 0.0028 * Math.abs(t * 2 - 1), -0.138 + 0.1557 * t];
    teeth.push([z + 0.0019, y - 0.0028], [z, y]);
  }
  b.slab("buttPad", RUBBER, [
    [-0.5598, 0.0436], [-0.5587, -0.1553], [-0.5613, -0.1624], [-0.5832, -0.1662], [-0.5882, -0.1583], ...teeth, [-0.5903, 0.0299], [-0.5898, 0.0461], [-0.5852, 0.0497], [-0.5664, 0.0487],
  ], 0.0505, 0.0022);

  // The rifle itself is finished. Merge it before any optic is built, so a
  // sight's parts can never end up inside the weapon's colour groups.
  const meshes: ViewSegment[] = b.merge("rifle", root);

  // --- magazine: FN's straight steel twenty, the floor of it a wedge ---
  // Black on every finish, so all of its detail is relief. It stands square, so it
  // leaves its well straight down (`WeaponParts.magDrop`, absent). Built after the
  // weapon's own merge and merged into a joint of its own, so the reload can drop
  // it out of the well — see `WeaponParts.magazine`.
  const magazine = b.joint(`${prefix}_magazine`, root);
  const mag = (name: string, p: readonly ProfilePoint[], w: number, bevel: number) => b.slab(name, KIT_BLACK, p, w, bevel);
  mag("magBox", [[0.0684, -0.0022], [-0.0415, -0.0022], [-0.042, -0.2056], [0.0679, -0.1909]], 0.0355, 0);
  // A spine at each end, a flat between them, and the ridge pressed down it.
  // Each runs down to the floor plate, which slopes: front, back, the foot at each, across.
  for (const [z0, z1, y0, y1, w] of [
    [0.0689, 0.0516, -0.1907, -0.1931, 0.0405],
    [0.0404, -0.0257, -0.1946, -0.2034, 0.0385],
    [0.0099, 0.0055, -0.1987, -0.1992, 0.0402],
    [-0.0308, -0.0428, -0.2041, -0.2057, 0.0405],
  ] as const) {
    mag("magPress", [[z0, 0], [z1, 0], [z1, y1], [z0, y0]], w, 0.0014);
  }
  // The floor plate, a wedge open through the middle.
  mag("magFloorTop", [[0.0689, -0.1904], [0.0353, -0.1939], [-0.041, -0.2077], [-0.039, -0.2117], [-0.0186, -0.2107], [0.0429, -0.1975], [0.0684, -0.196]], 0.0445, 0.0015);
  mag("magFloorFront", [[0.0689, -0.1919], [0.0628, -0.1939], [0.0612, -0.2133], [0.0684, -0.2133]], 0.0445, 0.0015);
  mag("magFloor", [[0.0684, -0.2112], [-0.0194, -0.2097], [-0.0395, -0.2077], [-0.0384, -0.2163], [-0.0308, -0.2183], [0.0175, -0.2196], [0.0653, -0.2173], [0.0689, -0.2143]], 0.0455, 0.002);
  mag("magFloorCore", [[0.0628, -0.1939], [0.0353, -0.1955], [-0.0194, -0.2102], [0.0628, -0.2122]], 0.0255, 0);
  meshes.push(...b.merge("rifleMag", magazine));

  // Every colour group the WEAPON itself merged, taken before the optics are
  // built so a finish can never reach one — see `WeaponBuild.takeFinish`.
  const finish = b.takeFinish();

  const optics = buildOptics(b, MOUNT, prefix);
  meshes.push(...optics.meshes);

  return {
    root,
    muzzle: new Vector3(0, BORE_Y, MUZZLE_Z),
    // The middle of the port on the right of the receiver.
    ejectPort: new Vector3(0.037, 0.0176, 0.0171),
    trigger: TRIGGER,
    grip: {
      hand: GRIP_HAND,
      elbow: GRIP_ELBOW,
      hold: onPistolGrip(GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake, TRIGGER),
    },
    support: { elbow: SUPPORT_ELBOW, hold: onForegrip(FOREGRIP_AT.y, FOREGRIP_AT.z, 0, 0.056) },
    magazine,
    // A dry SCAR locks its carrier back, and the heel of the support hand drops
    // it off the paddle over the magazine release on the left (`boltCatch`
    // above). The fist stands off it to the left and is driven in along x.
    reload: {
      style: "rifle",
      action: {
        kind: "catch",
        // The foot of the paddle: struck at its middle, the thumb reaches the
        // body of a big scope.
        hand: new Vector3(-0.037, -0.009, -0.0534),
        strike: new Vector3(0.036, 0.006, 0),
      },
    },
    finish,
    sights: { kind: "fitted", assemblies: optics.sights },
    meshes,
  };
}
