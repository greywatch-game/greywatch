/**
 * SmgModel.ts — Builds the submachine gun, a SIG MPX measured off the maker's own
 * square-on photograph, and hangs the same optics off its rail.
 * Returns WeaponParts, exactly as RifleModel does: the builders are
 * interchangeable to everything above them, which is what lets `ViewModel`
 * carry any one.
 * Invariants: assembled at the origin with the root at identity and merged
 * before it is moved — `weaponKit.ts` owns that contract and the primitives.
 * The optics are `optics.ts`'s, and land correctly on this weapon's lower rail
 * without a number being re-tuned because they are built against `MOUNT`.
 * Never: a height or a length authored by eye. The photograph was scaled off its
 * own rail slots (10 mm apart). It is of the K, whose barrel is 89 mm shorter:
 * everything behind the handguard's first slots is the photograph's, and the
 * handguard is run on by two more of its own (`docs/weapons.md`, "The submachine
 * gun").
 */
import { Vector3 } from "../math";
import type { CelMaterialFactory } from "../shaders/CelShader";
import type { ProfilePoint } from "./facet";
import { buildOptics, type OpticMount } from "./optics";
import {
  onPistolGrip,
  underHandguard,
  BODY,
  KIT_BLACK,
  magDropAxis,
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
/** What is sunk into the black hardware. `RUBBER` would do but for a finish repainting it. */
const SUNK = "#0c0d10";

/**
 * Top face of the receiver's rail, 40 mm over the bore. Lower than the rifle's,
 * because the whole weapon is: a pistol-calibre bolt does not need the receiver
 * depth a rifle cartridge does.
 */
const RAIL_TOP = 0.075;

/** The flat the rail stands on. */
const DECK = 0.0685;

/** Height of the bore above the origin. Everything on the barrel is written against it. */
const BORE_Y = 0.0197;

/** The upper's back face, where the action ends and the handguard begins, and the handguard's mouth. */
const UPPER_REAR = -0.2299;
const GUARD_REAR = 0.0225;
const GUARD_FRONT = 0.2964;

/** Where the upper sits down on the lower. */
const SPLIT = -0.0026;

const MUZZLE_Z = 0.349;

/**
 * Where the SMG offers its rail. The iron stations are 0.43 apart against the
 * rifle's 0.69: a short sight radius is exactly what makes irons on a
 * close-quarters weapon less precise, and it falls out of the receiver's length.
 */
const MOUNT: OpticMount = {
  railTop: RAIL_TOP,
  mountZ: -0.02,
  ironRearZ: -0.163,
  ironFrontZ: 0.268,
  // The rail ends with the handguard at 0.296, and the muzzle past it is lower.
  reach: 0.316,
};

/** The middle of the trigger's face, where the firing finger's pad lies: a flat blade. */
const TRIGGER = new Vector3(0, -0.0745, -0.1118);
/** The grip's pivot: under the web of the hand. It is laid back further than any other in the kit. */
const GRIP_AT = { y: -0.0635, z: -0.1721, rake: 0.49 } as const;
/** The firing hand, which a reload turns the weapon about, and each arm's elbow, in weapon-local units. */
const GRIP_HAND = new Vector3(0.02, -0.118, -0.2);
const GRIP_ELBOW = new Vector3(0.26, -0.488, -0.54);
const SUPPORT_ELBOW = new Vector3(-0.3, -0.48, -0.1);

/**
 * The line the magazine leaves its well along. NEGATIVE because a box magazine
 * leans toward the MUZZLE, and a pivot's positive `rotX` sends everything below
 * it backwards (see `magDropAxis`). It is curved, so this is its own line at the
 * mouth of the well.
 */
const MAG_RAKE = -0.25;

/** One half of a section seen from the muzzle, top to bottom, `[x, y]`; the other is its mirror. */
type HalfSection = readonly (readonly [number, number])[];

/** The upper's crown: the deck, the groove under the rail, and the shoulder swelling out below it. */
const CROWN: HalfSection = [
  [0.0185, DECK],
  [0.0202, 0.0665],
  [0.0202, 0.0629],
  [0.0252, 0.0552],
  [0.0275, 0.0458],
];

/** The ledge along the foot of the upper, standing out over the split. */
const LEDGE: HalfSection = [
  [0.0275, 0.022],
  [0.0297, 0.0174],
  [0.0297, 0.0069],
  [0.027, SPLIT],
];

/** The upper whole, and with each of the two pockets milled along its flank. */
const UPPER: HalfSection = [...CROWN, ...LEDGE];
const UPPER_FLUTE: HalfSection = [...CROWN, [0.0275, 0.0452], [0.0226, 0.0409], [0.0226, 0.028], [0.0275, 0.0236], ...LEDGE];
const UPPER_PORT: HalfSection = [...CROWN, [0.0275, 0.0447], [0.0228, 0.0438], [0.0228, 0.0183], ...LEDGE.slice(1)];

/**
 * The handguard's flats, `[x, y]` where each meets the next: the crown's shoulder
 * run on, a step out, a chamfer, the side, a deeper chamfer, and the floor.
 */
const GUARD = {
  shoulder: [[0.0202, 0.062], [0.0275, 0.0451]],
  chamfer: [[0.0302, 0.0451], [0.0326, 0.0302]],
  side: [[0.0326, 0.0302], [0.0326, 0.0042]],
  under: [[0.0326, 0.0042], [0.0222, -0.0154]],
} as const;

/** M-LOK: slots 32 mm by 7 at 40 mm apart. */
const SLOT = { half: 0.0225, tall: 0.0048, pitch: 0.056 } as const;

/** Letters in strokes on a 1 by 1.4 cell, `[x0, y0, x1, y1]` from its foot, for the marking. */
const GLYPHS: Record<"M" | "P" | "X", readonly (readonly [number, number, number, number])[]> = {
  M: [[0, 0, 0, 1.4], [0, 1.4, 0.5, 0.6], [0.5, 0.6, 1, 1.4], [1, 1.4, 1, 0]],
  P: [[0, 0, 0, 1.4], [0, 1.4, 1, 1.4], [1, 1.4, 1, 0.7], [1, 0.7, 0, 0.7]],
  X: [[0, 0, 1, 1.4], [0, 1.4, 1, 0]],
};

/** A rectangle with its corners cut, as a side profile. */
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

/** A slanted vent, leaning forward as it goes down: `z` its top front corner. */
function vent(z: number, long: number, lean: number, y0: number, y1: number): ProfilePoint[] {
  return [[z, y1], [z - long, y1], [z - long + lean, y0], [z + lean, y0]];
}

/**
 * Builds a cel-styled SIG MPX with the 8 inch barrel. Local +z is the barrel
 * axis, origin at the receiver centre — the same frame the rifle is built in, so
 * the viewmodel poses either one with the same numbers — with the bore `BORE_Y`
 * above it.
 *
 * What makes it an MPX rather than any short rifle, each of it measured:
 *
 * - **The upper**, one piece from the stock to the muzzle under an unbroken rail:
 *   a fluted flank, a ledge along its foot, and the port in a pocket of its own.
 * - **The handguard hung under its front**, slotted down the sides and vented
 *   through both chamfers: daylight goes right through it, under the barrel.
 * - **A deep magazine well ahead of an oval guard**, and a magazine CURVED hard
 *   forward out of it.
 * - **The skeleton stock**: one plate, cut through five times, on a folding hinge.
 * - **The grip**, laid back 28 degrees.
 *
 * Built as the rifle is — sections run along the bore, bevelled profile slabs and
 * contoured lofts, detail at its real scale, controls small and dark — see
 * `docs/weapons.md`'s procedural-models section.
 */
export function buildSmg(
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
): WeaponParts {
  const root = view.joint(`${prefix}_smg`, parent);
  const b = new WeaponBuild(mats, prefix, view, root);
  b.paint("kitBlack", KIT_BLACK, false, "polymer");
  b.paint("kitSteel", STEEL, false, "polymer");
  b.paint("kitSunk", SUNK, false, "none");

  /** A section drawn from the muzzle and run along the bore: what a slab is to a side view. */
  const run = (name: string, color: string, half: HalfSection, z0: number, z1: number, bevel: number) => {
    const across = b.pivot(`${name}Run`, 0, 0, (z0 + z1) / 2, 0);
    across.rotation.y = Math.PI / 2;
    const left = half.map(([x, y]): ProfilePoint => [-x, y]).reverse();
    b.slab(name, color, [...half, ...left], z1 - z0, bevel, 0, across);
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
    for (const side of [-1, 1]) b.slab(name, color, profile, width, bevel, side * x, b.frame, holes);
  };
  /**
   * One of the handguard's flats, on both sides: a plate `thick` inward from the
   * line between `top` and `foot`, its outline and holes given as they are seen
   * square on.
   */
  const flat = (
    name: string,
    [[x0, y0], [x1, y1]]: readonly [readonly [number, number], readonly [number, number]],
    outline: readonly ProfilePoint[],
    holes: readonly (readonly ProfilePoint[])[],
    thick: number,
  ) => {
    const mid = (y0 + y1) / 2;
    const stretch = Math.hypot(x0 - x1, y0 - y1) / (y0 - y1);
    const laid = (p: readonly ProfilePoint[]) => p.map(([z, y]): ProfilePoint => [z, (y - mid) * stretch]);
    for (const side of [-1, 1]) {
      const plane = b.pivot(name, (side * (x0 + x1)) / 2, mid, 0, 0);
      plane.rotation.z = -side * Math.atan2(x0 - x1, y0 - y1);
      b.slab(name, BODY, laid(outline), thick, 0, (-side * thick) / 2, plane, holes.map(laid));
    }
  };

  // --- upper receiver, its flank milled out twice: a long flute, and the pocket
  // the port is in ---
  const fluteFront = -0.0803;
  const portRear = -0.0636;
  const portFront = 0.0158;
  run("upperFlute", BODY, UPPER_FLUTE, UPPER_REAR, fluteFront, 0);
  run("upper", BODY, UPPER, -0.0714, portRear, 0);
  run("upperNeck", BODY, UPPER_FLUTE, fluteFront, -0.0714, 0);
  run("upperPort", BODY, UPPER_PORT, portRear, portFront, 0);
  run("upperFront", BODY, UPPER, portFront, GUARD_REAR - 0.0018, 0);
  // The joint where the handguard goes on, dark all round.
  run("joint", RUBBER, UPPER.map(([x, y]) => [x - 0.003, y] as const), GUARD_REAR - 0.004, GUARD_REAR + 0.003, 0);
  // The flute's round front end, and the pocket's two sloped ones.
  both("fluteEnd", BODY, [
    [-0.0709, 0.0461], [-0.0709, 0.0221], [-0.0807, 0.022], [-0.0807, 0.024], [-0.0767, 0.0252], [-0.0736, 0.0283], [-0.0718, 0.0321], [-0.0714, 0.0348], [-0.0718, 0.0374], [-0.0736, 0.0412], [-0.0767, 0.0443], [-0.0807, 0.0454], [-0.0807, 0.046],
  ], 0.0045, 0, 0.02525);
  both("portRearRamp", BODY, [[-0.064, 0.0457], [-0.064, 0.0181], [-0.0596, 0.0182], [-0.0662, 0.0457]], 0.0045, 0, 0.0252);
  both("portFrontRamp", BODY, [[0.0162, 0.0462], [0.0162, 0.0186], [0.0127, 0.0186], [0.0187, 0.0462]], 0.0045, 0, 0.0252);
  // The rail, at a real rail's pitch and very nearly its width: the clamps of
  // the optics are what stop it going narrower.
  b.picatinny("rail", 0, DECK, -0.17, 34, { width: 0.034, height: RAIL_TOP - DECK, pitch: 0.014 });

  // The port on the right, open on the bolt, its cover hanging from the ledge.
  b.slab("portFrame", BODY, [[-0.0511, 0.0431], [0.0076, 0.0435], [0.0076, 0.0128], [-0.0511, 0.0124]], 0.0046, 0.0008, 0.0261, b.frame, [
    pad(-0.0471, 0.0031, 0.0174, 0.0383, 0.0022),
  ]);
  b.slab("portDark", RUBBER, pad(-0.0489, 0.0049, 0.016, 0.0396, 0.001), 0.002, 0, 0.0228);
  b.slab("boltInPort", STEEL, pad(-0.0449, -0.0053, 0.0209, 0.0365, 0.002), 0.003, 0.0008, 0.0236);
  b.slab("boltGroove", RUBBER, pad(-0.0422, -0.0089, 0.0276, 0.03, 0.0008), 0.003, 0, 0.0239);
  b.slab("portCover", BODY, pad(-0.048, 0.0045, -0.0067, 0.0098, 0.002), 0.003, 0.0008, 0.0322);
  b.slab("portCoverIn", KIT_BLACK, pad(-0.0436, 0, -0.0044, 0.0071, 0.002), 0.001, 0, 0.0339);
  b.pin("coverHinge", KIT_BLACK, 0.004, 0.003, 0.0307, 0.0107, -0.0458);
  b.slab("coverHingeBar", KIT_BLACK, pad(-0.0358, -0.008, 0.0094, 0.012, 0.0008), 0.002, 0, 0.0305);

  // --- the lower's back end stands up behind the upper, and the flute runs out in it ---
  const HUMP: readonly ProfilePoint[] = [[-0.2493, 0.046], [-0.2344, 0.0577], [-0.2295, 0.0577], [-0.2295, -0.0043], [-0.2404, -0.0044], [-0.2464, 0.0005], [-0.2493, 0.0094]];
  b.slab("hump", POLYMER, HUMP, 0.0476, 0.0015);
  both("humpCheek", POLYMER, [
    ...HUMP.slice(0, 3), [-0.2295, 0.0444], [-0.2352, 0.0435], [-0.2397, 0.0401], [-0.2421, 0.0336], [-0.2397, 0.0272], [-0.2352, 0.0239], [-0.2295, 0.0231], ...HUMP.slice(3),
  ], 0.0045, 0.0012, 0.0258);

  // --- charging handle: an AR's, a latch at each end of the T ---
  b.slab("chStem", KIT_BLACK, [[-0.2326, 0.0693], [-0.1803, 0.0696], [-0.1803, 0.0756], [-0.2286, 0.0753], [-0.2326, 0.0726]], 0.0345, 0.0012);
  b.slab("chHandle", KIT_BLACK, [[-0.2357, 0.0593], [-0.2077, 0.0594], [-0.2077, 0.0697], [-0.2103, 0.0734], [-0.2277, 0.0733], [-0.2357, 0.069]], 0.052, 0.002);
  both("chLatch", KIT_BLACK, [[-0.2344, 0.0602], [-0.1885, 0.06], [-0.1885, 0.0662], [-0.2068, 0.067], [-0.2103, 0.0714], [-0.2299, 0.0713], [-0.2344, 0.0677]], 0.0085, 0.002, 0.0318);
  for (let i = 0; i < 5; i++) both("chRib", RUBBER, pad(-0.2304 + i * 0.004, -0.2288 + i * 0.004, 0.0618, 0.0703, 0), 0.001, 0, 0.0361);

  // --- handguard: the crown carried on over it, and five plates hung round the
  // barrel with nothing inside but the barrel ---
  const front = GUARD_FRONT;
  run("crown", BODY, [...CROWN.slice(0, 3), [0.0202, 0.0616]], GUARD_REAR, front, 0);
  const vents: ProfilePoint[][] = [];
  for (let i = 0; i < 5; i++) vents.push(vent(0.2788 - i * 0.028, 0.0072, 0.0092, 0.05, 0.0607));
  flat("guardShoulder", GUARD.shoulder, [[0.0225, 0.0623], [0.2964, 0.0633], [0.2964, 0.046], [0.0225, 0.0449]], vents, 0.004);
  flat("guardChamfer", GUARD.chamfer, [[0.0225, 0.0449], [0.2964, 0.046], [0.2964, 0.0311], [0.0225, 0.03]], [], 0.005);
  const slots: ProfilePoint[][] = [];
  const slotMid = 0.0195;
  for (let i = 0; i < 4; i++) {
    const z = 0.2641 - i * SLOT.pitch;
    slots.push(pad(z - SLOT.half, z + SLOT.half, slotMid - SLOT.tall, slotMid + SLOT.tall, 0.0022));
  }
  slots.push(pad(0.0443, 0.0612, slotMid - SLOT.tall, slotMid + SLOT.tall, 0.0022));
  flat("guardSide", GUARD.side, [[0.0225, 0.03], [0.2964, 0.0311], [0.2964, 0.0051], [0.0225, 0.004]], slots, 0.0045);
  const under: ProfilePoint[][] = [];
  for (let i = 0; i < 9; i++) under.push(vent(0.2619 - i * 0.0242, 0.0118, 0.0112, -0.0116, -0.0002));
  flat("guardUnder", GUARD.under, [[0.0225, 0.004], [0.2964, 0.0051], [0.2964, -0.0145], [0.0592, -0.0153], [0.0565, -0.012], [0.028, -0.0093], [0.0249, -0.0026]], under, 0.004);
  // The step it stands out by, along its top.
  both("guardStep", BODY, [[0.0225, 0.0449], [0.2964, 0.046], [0.2964, 0.0429], [0.0225, 0.0418]], 0.006, 0, 0.0272);
  run("guardFloor", BODY, [[0.0222, -0.012], [0.0222, -0.0154]], 0.0592, front, 0);
  for (let i = 0; i < 4; i++) {
    const z = 0.2641 - i * SLOT.pitch;
    b.box("floorSlot", RUBBER, 0.0096, 0.001, SLOT.half * 2, 0, -0.0154 - 0.0003, z);
  }
  b.tube("barrelNut", KIT_BLACK, 0.034, 0.034, 0.03, 0, BORE_Y, GUARD_REAR + 0.015);
  // The hand stop in the first slot of the floor, hooked forward to keep the
  // fingers off the muzzle.
  b.slab("handstop", KIT_BLACK, [
    [0.2045, -0.0145], [0.2625, -0.0145], [0.2625, -0.0205], [0.2545, -0.0258], [0.2535, -0.0375], [0.2475, -0.0415], [0.2405, -0.0395], [0.2335, -0.0285], [0.2235, -0.0222], [0.2045, -0.0195],
  ], 0.024, 0.003);

  // --- barrel and flash hider: steel, whatever the rest is painted, and dark
  // where the barrel is seen through the slots: bare, it shines in every one ---
  const mouth = 0.3101;
  b.tube("barrelShroud", SUNK, 0.0225, 0.0225, front - 0.004 - GUARD_REAR, 0, BORE_Y, (front - 0.004 + GUARD_REAR) / 2);
  b.tube("barrel", STEEL, 0.0195, 0.0195, mouth - front + 0.006, 0, BORE_Y, (mouth + front - 0.006) / 2);
  b.tube("hiderCollar", STEEL, 0.0274, 0.0274, 0.0068, 0, BORE_Y, mouth + 0.0034);
  b.tube("hiderCore", SUNK, 0.0176, 0.0176, 0.0285, 0, BORE_Y, mouth + 0.017);
  b.shell("hiderStrut", STEEL, 0.0206, 0.0036, 0.024, BORE_Y, mouth + 0.0178, 6, Math.PI / 6, 0.62);
  b.shell("hiderCrown", STEEL, 0.0206, 0.0036, MUZZLE_Z - mouth - 0.029, BORE_Y, (MUZZLE_Z + mouth + 0.029) / 2, 12);

  // --- lower receiver: the well stands AHEAD of the guard and is the deepest
  // thing on the weapon ---
  b.slab("seam", RUBBER, [[-0.2281, -0.0061], [0.0249, -0.0044], [0.0249, 0], [-0.2281, -0.0016]], 0.0462, 0);
  b.slab("lower", POLYMER, [
    [-0.2404, -0.0044], [0.0587, -0.0024], [0.0592, -0.0127], [0.0432, -0.0243], [0.0351, -0.0275], [0.0289, -0.0315], [0.0258, -0.0382], [0.0258, -0.0533], [0.0336, -0.0866], [0.0231, -0.0934], [-0.0002, -0.0984], [-0.0302, -0.1013], [-0.054, -0.1014], [-0.054, -0.0527], [-0.0591, -0.0488], [-0.1888, -0.0496], [-0.1914, -0.0436], [-0.197, -0.0348], [-0.2037, -0.027], [-0.2148, -0.0207], [-0.2237, -0.0254], [-0.2593, -0.0081], [-0.2593, -0.0045],
  ], 0.0455, 0.002);
  // The well's flared mouth, swept up to the front as the magazine is.
  b.slab("wellLip", POLYMER, [
    [0.0309, -0.0849], [0.0351, -0.0924], [0.0276, -0.0976], [0.0009, -0.1042], [-0.0302, -0.1064], [-0.0529, -0.1066], [-0.0538, -0.0983], [-0.0191, -0.0963], [0.0098, -0.0919],
  ], 0.052, 0.002);
  // The guard is one with the lower, and its opening an oval.
  b.slab("guard", POLYMER, [
    [-0.1454, -0.0478], [-0.0514, -0.0472], [-0.0514, -0.1005], [-0.0551, -0.0954], [-0.0602, -0.0928], [-0.0725, -0.0924], [-0.0769, -0.094], [-0.0892, -0.097], [-0.1098, -0.0989], [-0.1258, -0.0932], [-0.1454, -0.0923],
  ], 0.024, 0.0012, 0, b.frame, [[
    [-0.1374, -0.0677], [-0.1358, -0.0599], [-0.1303, -0.0532], [-0.1203, -0.0492], [-0.0836, -0.0485], [-0.0747, -0.0518], [-0.0691, -0.0595], [-0.0669, -0.0673], [-0.068, -0.074], [-0.0747, -0.0829], [-0.0836, -0.0905], [-0.0903, -0.0935], [-0.1098, -0.0951], [-0.1147, -0.0936], [-0.1236, -0.0877], [-0.1325, -0.0788], [-0.1365, -0.0726],
  ]]);
  // A flat blade, straight down to a point.
  b.slab("trigger", METAL, [[-0.1196, -0.0476], [-0.1116, -0.0476], [-0.1121, -0.0742], [-0.1129, -0.0849], [-0.1147, -0.0832], [-0.1169, -0.0654]], 0.0085, 0.001);

  // The controls, the same on both flanks and black on every finish.
  both("catchBed", RUBBER, [[-0.1014, -0.0039], [-0.0743, -0.0037], [-0.0743, -0.0197], [-0.1014, -0.0199]], 0.001, 0, 0.0228);
  both("wellPad", POLYMER, [[-0.0743, -0.0042], [0.0254, -0.0035], [0.0254, -0.0278], [-0.0102, -0.028], [-0.018, -0.0225], [-0.0743, -0.022]], 0.0035, 0.001, 0.0238);
  both("boltCatch", KIT_BLACK, [[-0.0969, -0.0108], [-0.0758, -0.01], [-0.0669, -0.0117], [-0.0313, -0.0115], [-0.0313, -0.0188], [-0.0669, -0.0201], [-0.0758, -0.0184], [-0.0969, -0.0186]], 0.0055, 0.0012, 0.0265);
  for (let i = 0; i < 5; i++) both("catchRib", RUBBER, pad(-0.0943 + i * 0.0036, -0.0929 + i * 0.0036, -0.0178, -0.0118, 0), 0.001, 0, 0.0293);
  both("releaseFence", POLYMER, [
    [-0.0714, -0.0242], [-0.0425, -0.024], [-0.0425, -0.0427], [-0.0473, -0.0516], [-0.0547, -0.0554], [-0.0714, -0.0555],
  ], 0.004, 0.001, 0.0238, [[[-0.068, -0.0264], [-0.0525, -0.0263], [-0.0525, -0.0454], [-0.0569, -0.0508], [-0.068, -0.0508]]]);
  both("magRelease", KIT_BLACK, [[-0.0669, -0.0273], [-0.0565, -0.0272], [-0.0565, -0.0454], [-0.0609, -0.0497], [-0.0669, -0.049]], 0.0065, 0.0012, 0.0238);
  b.pin("selDisc", KIT_BLACK, 0.0196, 0.0505, 0, -0.0271, -0.1574);
  both("selLever", KIT_BLACK, [[-0.1792, -0.0271], [-0.1759, -0.0233], [-0.1659, -0.0237], [-0.1574, -0.0212], [-0.1525, -0.0274], [-0.1574, -0.0336], [-0.1659, -0.0319], [-0.1765, -0.0309]], 0.0045, 0.001, 0.0256);
  b.pin("rearPin", STEEL, 0.0142, 0.0492, 0, -0.0104, -0.1859);
  b.pin("frontPin", STEEL, 0.0133, 0.0492, 0, -0.0198, 0.0387);
  b.pin("smallPin", RUBBER, 0.0045, 0.0463, 0, -0.0347, -0.1181);
  b.pin("smallPin", RUBBER, 0.0045, 0.0463, 0, -0.0914, -0.0462);
  // The maker's roundel on the well, and the model over it on the left.
  b.pin("roundel", RUBBER, 0.031, 0.0464, 0, -0.0654, -0.0102);
  b.pin("roundelFace", POLYMER, 0.0272, 0.0472, 0, -0.0654, -0.0102);
  for (const dy of [-0.0055, 0, 0.0055]) b.box("roundelMark", RUBBER, 0.048, 0.0018, 0.013, 0, -0.0654 + dy, -0.0102);
  let pen = -0.1069;
  for (const c of ["M", "P", "X"] as const) {
    const u = 0.0062;
    const foot = -0.0431;
    for (const [x0, y0, x1, y1] of GLYPHS[c]) {
      const [za, ya, zb, yb] = [pen - x0 * u, foot + y0 * u, pen - x1 * u, foot + y1 * u];
      const t = 0.0006 / Math.hypot(zb - za, yb - ya);
      const [nz, ny] = [(yb - ya) * t, (za - zb) * t];
      b.slab("mark", METAL, [[za + nz, ya + ny], [zb + nz, yb + ny], [zb - nz, yb - ny], [za - nz, ya - ny]], 0.001, 0, -0.0228);
    }
    pen -= 0.0094;
  }

  // --- grip: SIG's, waisted under a beavertail, a panel of stipple down each side ---
  const gripPivot = b.pivot("gripPivot", 0, GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake);
  b.upright("grip", POLYMER, [
    spanRing(-0.1236, 0.0425, 0.0392, -0.0268),
    spanRing(-0.1185, 0.0455, 0.0412, -0.0287),
    spanRing(-0.1125, 0.046, 0.0374, -0.0286),
    spanRing(-0.1075, 0.0455, 0.0306, -0.0279),
    spanRing(-0.08, 0.0445, 0.03, -0.0262),
    spanRing(-0.05, 0.043, 0.0288, -0.0243),
    spanRing(-0.034, 0.0422, 0.0282, -0.0232),
    spanRing(-0.0252, 0.0416, 0.0283, -0.0229),
    spanRing(-0.0165, 0.041, 0.0328, -0.0243),
    spanRing(-0.0085, 0.0405, 0.0346, -0.0283),
    spanRing(0.0015, 0.04, 0.0296, -0.0374),
    spanRing(0.0052, 0.0385, 0.0276, -0.0484),
    spanRing(0.0105, 0.035, 0.0248, -0.0636),
  ], gripPivot);
  // Its top, let into the back of the lower and run up to the beavertail.
  b.slab("gripTop", POLYMER, [
    [-0.2237, -0.0209], [-0.2237, -0.0305], [-0.2126, -0.036], [-0.2048, -0.0437], [-0.201, -0.057], [-0.2014, -0.067], [-0.2037, -0.0748], [-0.1948, -0.0848], [-0.1636, -0.0995], [-0.1543, -0.0952], [-0.145, -0.0923], [-0.145, -0.0478], [-0.1888, -0.0481], [-0.1926, -0.037], [-0.2014, -0.0237], [-0.2148, -0.0193],
  ], 0.037, 0.006);
  b.slab("gripPanel", RUBBER, [
    [-0.0195, -0.0342], [0.0172, -0.0342], [0.0228, -0.0385], [0.0236, -0.1005], [0.0195, -0.1062], [-0.0165, -0.1062], [-0.0212, -0.1005], [-0.0205, -0.05],
  ], 0.0474, 0.0008, 0, gripPivot);
  b.box("gripPlug", RUBBER, 0.024, 0.0016, 0.019, 0, -0.124, 0.004, gripPivot);

  // --- the stock: one plate on edge, cut through along the arm and down the butt,
  // folding on a hinge at the back of the receiver ---
  const STOCK_HOLES: readonly (readonly ProfilePoint[])[] = [
    pad(-0.473, -0.426, 0.0237, 0.0328, 0.0036),
    pad(-0.4151, -0.368, 0.0237, 0.0328, 0.0036),
    pad(-0.3573, -0.31, 0.0237, 0.0328, 0.0036),
  ];
  const BUTT_HOLES: readonly (readonly ProfilePoint[])[] = [
    [[-0.501, 0.0328], [-0.4872, 0.0329], [-0.4852, 0.0296], [-0.4872, 0.0223], [-0.491, 0.0187], [-0.5105, 0.0152], [-0.5145, 0.0174], [-0.5134, 0.0214]],
    [[-0.5099, -0.0172], [-0.5012, -0.0163], [-0.5001, -0.0212], [-0.5034, -0.0506], [-0.505, -0.0532], [-0.5065, -0.0501]],
  ];
  const FRONT_EDGE: readonly ProfilePoint[] = [[-0.4727, 0.0146], [-0.4798, 0.0128], [-0.4847, 0.0087], [-0.4874, 0.0011], [-0.4883, -0.0089], [-0.491, -0.0456], [-0.4921, -0.0645], [-0.495, -0.0712], [-0.5016, -0.0748], [-0.5136, -0.0762]];
  b.slab("stock", POLYMER, [[-0.5283, 0.0438], [-0.2833, 0.0447], [-0.2833, 0.0158], ...FRONT_EDGE], 0.0165, 0.0018, 0, b.frame, [...STOCK_HOLES, ...BUTT_HOLES]);
  b.slab("butt", POLYMER, [[-0.5283, 0.0431], [-0.4812, 0.0434], [-0.4781, 0.0386], [-0.4781, 0.0212], [-0.4816, 0.015], ...FRONT_EDGE.slice(1)], 0.0265, 0.003, 0, b.frame, BUTT_HOLES);
  for (let i = 0; i < 9; i++) b.box("buttRib", RUBBER, 0.0205, 0.0022, 0.003, 0, -0.0101 - i * 0.0062, -0.4885 - i * 0.0004);
  b.pin("buttQD", STEEL, 0.0222, 0.029, 0, 0.0001, -0.5061);
  b.pin("buttQDHole", RUBBER, 0.0128, 0.0296, 0, 0.0001, -0.5061);
  b.pin("buttHole", RUBBER, 0.0068, 0.0271, 0, -0.0652, -0.5056);
  b.slab("buttPad", RUBBER, [
    [-0.5279, 0.0433], [-0.5483, 0.0434], [-0.5528, 0.0412], [-0.5539, 0.0367], [-0.5528, 0.0196], [-0.539, -0.057], [-0.535, -0.0699], [-0.5297, -0.0763], [-0.5234, -0.0785], [-0.5132, -0.0764],
  ], 0.0385, 0.004);
  b.slab("buttPadLine", KIT_BLACK, [[-0.5372, 0.0404], [-0.5297, 0.04], [-0.5163, -0.0706], [-0.5245, -0.0725]], 0.0392, 0.0004);
  // The hinge.
  b.slab("armCollar", KIT_BLACK, [[-0.2846, 0.0452], [-0.2715, 0.0452], [-0.2715, 0.015], [-0.2846, 0.0149]], 0.026, 0.002);
  b.slab("hinge", KIT_BLACK, [[-0.2719, 0.0421], [-0.2615, 0.0489], [-0.2477, 0.0489], [-0.2477, 0.0089], [-0.2597, 0.0088], [-0.2615, 0.0124], [-0.2719, 0.0123]], 0.038, 0.003);
  b.pin("hingeBolt", STEEL, 0.0125, 0.0395, 0, 0.0264, -0.2646);
  b.pin("hingeBoltHole", RUBBER, 0.0062, 0.0402, 0, 0.0264, -0.2646);
  b.slab("hingeCatch", KIT_BLACK, [[-0.2802, 0.0136], [-0.2597, 0.0137], [-0.2593, -0.0161], [-0.2775, -0.0168], [-0.2797, 0.0003]], 0.028, 0.002);
  both("catchPocket", RUBBER, [[-0.2748, -0.0037], [-0.2642, -0.0036], [-0.2642, -0.0141], [-0.2744, -0.0142]], 0.001, 0, 0.0139);

  // The gun itself is finished. Merge it before any optic is built, so a
  // sight's parts can never end up inside the weapon's colour groups.
  const meshes: ViewSegment[] = b.merge("smg", root);

  // The magazine: the thirty-five, its curve the photograph's, dark windows down
  // its front edge. Black on every finish, so its detail is relief. Merged into a
  // joint of its own so the reload can pull it out (`WeaponParts.magazine`).
  const magazine = b.joint(`${prefix}_magazine`, root);
  const mag = (name: string, color: string, p: readonly ProfilePoint[], w: number, bevel: number) => b.slab(name, color, p, w, bevel);
  mag("mag", KIT_BLACK, [
    [-0.0431, -0.0449], [-0.0378, -0.0738], [-0.0291, -0.1071], [-0.0169, -0.1492], [-0.0013, -0.1918], [0.0187, -0.2413], [0.0347, -0.2783], [0.0832, -0.2549], [0.0632, -0.207], [0.0476, -0.1688], [0.0331, -0.1267], [0.0258, -0.0989], [0.0196, -0.0712], [0.0147, -0.0445],
  ], 0.031, 0.0025);
  // The flank stands proud behind the windows.
  mag("magFlank", KIT_BLACK, [
    [-0.0236, -0.1115], [-0.0138, -0.1479], [0.0016, -0.1905], [0.0216, -0.2402], [0.032, -0.2645], [0.0614, -0.251], [0.0432, -0.2067], [0.0276, -0.1623], [0.0154, -0.1223], [0.0125, -0.1112],
  ], 0.034, 0.0015);
  for (const cell of [
    [[0.0187, -0.1223], [0.0243, -0.1143], [0.0307, -0.14], [0.0231, -0.1427]],
    [[0.0269, -0.1512], [0.0356, -0.1489], [0.0458, -0.1744], [0.0378, -0.18]],
    [[0.0409, -0.1858], [0.0498, -0.1848], [0.0601, -0.2105], [0.052, -0.2159]],
    [[0.0558, -0.2226], [0.0647, -0.2199], [0.0758, -0.2469], [0.0667, -0.2523]],
  ] as const) mag("magWindow", SUNK, cell, 0.0322, 0);
  for (let i = 0; i < 4; i++) {
    mag("magHatch", SUNK, [[0.0325, -0.2463], [0.0338, -0.2441], [0.0476, -0.2555], [0.0454, -0.2567]].map(([z, y]): ProfilePoint => [z + i * 0.0052, y + i * 0.0026]), 0.0346, 0);
  }
  mag("magFloor", KIT_BLACK, [[0.0294, -0.2726], [0.0698, -0.2536], [0.0818, -0.2491], [0.0874, -0.2628], [0.0387, -0.2907], [0.0334, -0.2814]], 0.0385, 0.0025);
  meshes.push(...b.merge("smgMag", magazine));

  // Every colour group the WEAPON itself merged, taken before the optics are
  // built so a finish can never reach one — see `WeaponBuild.takeFinish`.
  const finish = b.takeFinish();

  const optics = buildOptics(b, MOUNT, prefix);
  meshes.push(...optics.meshes);

  return {
    root,
    muzzle: new Vector3(0, BORE_Y, MUZZLE_Z),
    ejectPort: new Vector3(0.034, 0.0285, -0.0236),
    trigger: TRIGGER,
    grip: { hand: GRIP_HAND, elbow: GRIP_ELBOW, hold: onPistolGrip(GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake, TRIGGER) },
    support: { elbow: SUPPORT_ELBOW, hold: underHandguard(-0.012, 0.155) },
    magazine,
    magDrop: magDropAxis(MAG_RAKE),
    // The MPX locks open on the last round, and its catch is on the left of the
    // lower over the magazine release (`boltCatch` above).
    reload: {
      style: "rifle",
      action: {
        kind: "catch",
        hand: new Vector3(-0.0295, -0.0147, -0.0847),
        strike: new Vector3(0.034, 0.006, 0),
      },
    },
    finish,
    sights: { kind: "fitted", assemblies: optics.sights },
    meshes,
  };
}
