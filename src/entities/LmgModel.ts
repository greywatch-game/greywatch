/**
 * LmgModel.ts — Builds the belt-fed light machine gun, an FN M249 measured off
 * FN's and the US services' square-on photographs, and hangs the same optics off
 * its rail.
 * Returns WeaponParts, exactly as the other builders do: all of them are
 * interchangeable to everything above them, which is what lets `ViewModel`
 * carry any one.
 * Invariants: assembled at the origin with the root at identity and merged
 * before it is moved — `weaponKit.ts` owns that contract and the primitives.
 * The optics are `optics.ts`'s, built against `MOUNT` rather than re-tuned.
 * Invariant: THE RAIL IS SPLIT, and nothing between its two halves stands
 * above `RAIL_TOP`. The feed cover's rail stops with the cover, and the front
 * sight's tower carries the front station at exactly the rail's height — see
 * `MOUNT`. The carry handle is FOLDED down the right flank for that reason.
 * Never: a height or a length authored by eye. The photograph is scaled off its
 * own rail slots (10 mm apart), which puts the whole gun within a hundredth or so
 * of its published length (`docs/weapons.md`, "The light machine gun").
 */
import { Vector3 } from "../math";
import type { CelMaterialFactory } from "../shaders/CelShader";
import type { ProfilePoint } from "./facet";
import { buildOptics, type OpticMount } from "./optics";
import {
  onPistolGrip,
  underHandguard,
  BODY,
  BRASS,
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
/** What is sunk into the black hardware. `RUBBER` would do but for a finish repainting it. */
const SUNK = "#0c0d10";
/** The ammunition pouch's nylon, and the jackets of the rounds in it: neither is the weapon's to repaint. */
const CLOTH = "#2f3237";
const COPPER = "#8f4f33";

/**
 * Top face of the rail, 52 mm over the bore and the highest in the kit bar the
 * carbine's. A belt-fed receiver is deep for a reason no other weapon here has:
 * the feed tray and the belt lying in it sit ON TOP of the bolt, so the cover —
 * which is what the rail is bolted to — starts where another weapon's rail
 * already is.
 */
const RAIL_TOP = 0.095;

/** The foot of the rail's teeth. */
const DECK = 0.0885;

/** Height of the bore above the origin. Everything on the barrel is written against it. */
const BORE_Y = 0.0225;

/** The front sight's station, on its tower over the gas block. */
const TOWER_Z = 0.5062;

/**
 * Where the LMG offers its rail.
 *
 * The rail is not continuous here: it runs the length of the feed cover and
 * stops with it, because past the cover there is a barrel that comes off the
 * gun, and nothing that has to be lifted away twice a fight carries the optic.
 * What bridges the gap is the front sight's tower on the gas block, with a short
 * rail of its own at exactly `RAIL_TOP`.
 */
const MOUNT: OpticMount = {
  railTop: RAIL_TOP,
  mountZ: -0.015,
  ironRearZ: -0.172,
  ironFrontZ: TOWER_Z,
};

const MUZZLE_Z = 0.8194;

/** The middle of the trigger's face, where the firing finger's pad lies. */
const TRIGGER = new Vector3(0, -0.0986, -0.0991);
/** The grip's pivot: under the web of the hand. */
const GRIP_AT = { y: -0.0855, z: -0.1545, rake: 0.46 } as const;
/**
 * The firing hand, which a reload turns the weapon about, and each arm's
 * elbow, in weapon-local units. The support hand is under the handguard, ahead of
 * the pouch, and its elbow out in front of it: any further back and the forearm
 * goes through the ammunition.
 */
const GRIP_HAND = new Vector3(0.02, -0.15, -0.18);
const GRIP_ELBOW = new Vector3(0.26, -0.55, -0.55);
const SUPPORT_ELBOW = new Vector3(-0.32, -0.53, 0.13);

/** One half of a section seen from the muzzle, top to bottom, `[x, y]`; the other is its mirror. */
type HalfSection = readonly (readonly [number, number])[];

/**
 * The receiver: a box of pressed sheet with the bolt carrier's two rails pushed
 * out along each flank and a channel between them, which is the line a Minimi is
 * read by from the side.
 */
const RECEIVER: HalfSection = [
  [0.0285, 0.0415],
  [0.0325, 0.0387],
  [0.0325, 0.0314],
  [0.029, 0.0286],
  [0.029, 0.0134],
  [0.0325, 0.0101],
  [0.0325, 0.0011],
  [0.0298, -0.0023],
  [0.0298, -0.04],
];

/** The heat shield over the barrel: a flat crown, a shoulder with the vents in it, a side. */
const SHIELD = {
  z0: 0.1544,
  z1: 0.398,
  crown: 0.0641,
  shoulder: [[0.0095, 0.0641], [0.0225, 0.0505]],
  side: [[0.0225, 0.0505], [0.0225, 0.03]],
} as const;

/** Where the belt runs, from the tray down into the pouch: `[x, y]` for each round, a link's pitch apart. */
const BELT: readonly (readonly [number, number])[] = [
  [-0.0455, 0.0502], [-0.049, 0.0337], [-0.051, 0.0169], [-0.0518, 0.0001], [-0.0518, -0.0167], [-0.051, -0.0335], [-0.05, -0.0502],
];
/** The back of a round's case: they lie along the gun, tips to the muzzle. */
const ROUND_Z = -0.0242;

/** The pouch: how far it hangs left of the middle, its length along the gun, and half its outline from the front. */
const POUCH = { x: -0.02, z0: -0.0305, z1: 0.0705 } as const;
const POUCH_HALF: HalfSection = [
  [0.08, -0.07], [0.0885, -0.092], [0.0915, -0.12], [0.0885, -0.15], [0.0765, -0.178], [0.0555, -0.199], [0.029, -0.211], [0.01, -0.2145],
];

/** Letters in strokes on a 1 by 1.4 cell, `[x0, y0, x1, y1]` from its foot, for the receiver's marking. */
const GLYPHS: Record<"M" | "2" | "4" | "9", readonly (readonly [number, number, number, number])[]> = {
  M: [[0, 0, 0, 1.4], [0, 1.4, 0.5, 0.6], [0.5, 0.6, 1, 1.4], [1, 1.4, 1, 0]],
  "2": [[0, 1.4, 1, 1.4], [1, 1.4, 1, 0.7], [1, 0.7, 0, 0.7], [0, 0.7, 0, 0], [0, 0, 1, 0]],
  "4": [[0, 1.4, 0, 0.6], [0, 0.6, 1, 0.6], [0.75, 1.4, 0.75, 0]],
  "9": [[1, 0.7, 0, 0.7], [0, 0.7, 0, 1.4], [0, 1.4, 1, 1.4], [1, 1.4, 1, 0], [1, 0, 0, 0]],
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

/** A round hole or a boss, as a side profile. */
function round(z: number, y: number, r: number, sides = 12): ProfilePoint[] {
  return Array.from({ length: sides }, (_, i): ProfilePoint => {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    return [z + r * Math.cos(a), y + r * Math.sin(a)];
  });
}

/**
 * Builds a cel-styled FN M249. Local +z is the barrel axis, origin at the receiver
 * — the same frame the other weapons are built in, so the viewmodel poses any of
 * them with the same numbers — with the bore `BORE_Y` above it.
 *
 * **The argument is the ammunition, and this is the one weapon here that shows
 * you its own.** Everything else about the silhouette is that belt being fed,
 * housed and paid for:
 *
 * - **The belt**, rounds lying ALONG the gun with their tips to the muzzle, a black
 *   link round each: out of the pouch, up the left flank and over the lip of the
 *   feed tray. The left is the flank the camera sees.
 * - **The pouch** under the receiver: black nylon, narrow front to back and wide
 *   across, because that is the way round the rounds lie.
 * - **The pressed receiver**, two rails and a channel down each flank, with the
 *   charging handle on the RIGHT, since the left is carrying the belt.
 * - **The feed cover and the split rail.** A belt is loaded from above, so the top
 *   of the receiver is a hinged lid, carrying the rail.
 * - **The handguard**, deep behind and cut away in front, with the heat shield over
 *   the barrel above it, the bipod's legs folded back into it and the tripod's lug
 *   in front.
 * - **The gas block**, carrying the front sight on a tower and the gas cylinder
 *   and its regulator under the barrel.
 * - **The stock**, a thin wrist rising to the receiver and a deep square butt.
 *
 * Built as the rifle is — sections run along the bore, bevelled profile slabs and
 * contoured lofts, detail at its real scale, controls small and dark — see
 * `docs/weapons.md`'s procedural-models section.
 */
export function buildLmg(
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
): WeaponParts {
  const root = view.joint(`${prefix}_lmg`, parent);
  const b = new WeaponBuild(mats, prefix, view, root);
  b.paint("kitBlack", KIT_BLACK, false, "polymer");
  b.paint("kitSteel", STEEL, false, "polymer");
  b.paint("kitSunk", SUNK, false, "none");
  b.paint("kitCloth", CLOTH, false, "canvas");
  b.paint("kitCopper", COPPER, false, "none");

  /** A section drawn from the muzzle and run along the bore, `x` off the middle: what a slab is to a side view. */
  const run = (name: string, color: string, half: HalfSection, z0: number, z1: number, bevel: number, x = 0) => {
    const across = b.pivot(`${name}Run`, x, 0, (z0 + z1) / 2, 0);
    across.rotation.y = Math.PI / 2;
    const left = half.map(([sx, y]): ProfilePoint => [-sx, y]).reverse();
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
  /** Rivet heads and pins through both flanks, standing `half` out from the middle. */
  const pins = (color: string, dia: number, half: number, at: readonly ProfilePoint[]) => {
    for (const [z, y] of at) b.pin("rivet", color, dia, half * 2, 0, y, z);
  };

  // --- receiver ---
  run("receiver", BODY, RECEIVER, -0.2724, 0.1103, 0);
  // The rear trunnion wrapped round the end of it, raked as the stock is.
  both("trunnion", BODY, [
    [-0.3199, 0.0584], [-0.2935, 0.0671], [-0.2626, 0.0612], [-0.262, -0.0013], [-0.2592, -0.0041], [-0.2434, -0.0062], [-0.2358, -0.0207], [-0.2429, -0.0332], [-0.2586, -0.0361], [-0.2592, -0.0637], [-0.2752, -0.0649], [-0.2845, -0.0583],
  ], 0.006, 0.0018, 0.0322);
  b.slab("trunnionCore", BODY, [[-0.3188, 0.0579], [-0.2935, 0.066], [-0.2592, 0.0629], [-0.2592, -0.0637], [-0.2752, -0.0644], [-0.2839, -0.0577]], 0.06, 0);
  pins(STEEL, 0.0102, 0.0358, [[-0.2977, 0.0238], [-0.2738, -0.0542]]);
  pins(SUNK, 0.0128, 0.0353, [[-0.278, 0.0234], [-0.2575, -0.0147], [-0.2766, -0.0301]]);
  // Spot welds down the wall, and the big buffer pin on the left.
  pins(STEEL, 0.0075, 0.0302, [[-0.2091, -0.0211], [-0.1107, -0.0141], [0.0974, -0.0321]]);
  b.pin("bufferPin", STEEL, 0.0235, 0.008, -0.034, 0.0185, -0.2912);
  // What is stamped into the left wall: the model, and a line of small print.
  let pen = -0.084;
  for (const c of ["M", "2", "4", "9"] as const) {
    const u = 0.0062;
    const foot = -0.0214;
    for (const [x0, y0, x1, y1] of GLYPHS[c]) {
      const [za, ya, zb, yb] = [pen - x0 * u, foot + y0 * u, pen - x1 * u, foot + y1 * u];
      const t = 0.0006 / Math.hypot(zb - za, yb - ya);
      const [nz, ny] = [(yb - ya) * t, (za - zb) * t];
      b.slab("mark", METAL, [[za + nz, ya + ny], [zb + nz, yb + ny], [zb - nz, yb - ny], [za - nz, ya - ny]], 0.001, 0, -0.03);
    }
    pen -= 0.0092;
  }
  b.box("mark", METAL, 0.001, 0.0013, 0.036, -0.03, -0.0282, -0.1017);

  // --- feed cover, and the rail on its riser ---
  b.slab("cover", BODY, [
    [-0.2929, 0.0747], [0.0158, 0.076], [0.0608, 0.0741], [0.0721, 0.0728], [0.0777, 0.0656], [0.0763, 0.0571], [0.0524, 0.0541], [0.0496, 0.0468], [0.0173, 0.046], [0.0116, 0.0544], [-0.0376, 0.0551], [-0.0443, 0.0539], [-0.0443, 0.041], [-0.2609, 0.0392], [-0.262, 0.0612], [-0.2752, 0.0627], [-0.2865, 0.0627], [-0.2929, 0.066],
  ], 0.0605, 0.0025);
  b.slab("coverSeam", SUNK, [[-0.262, 0.0409], [0.089, 0.0437], [0.089, 0.0403], [-0.262, 0.0375]], 0.0572, 0);
  b.slab("riser", BODY, [[-0.1937, 0.0741], [-0.1937, 0.0904], [0.0561, 0.0913], [0.0561, 0.0755]], 0.0235, 0.001);
  b.picatinny("rail", 0, DECK, -0.186, 18, { width: 0.034, height: RAIL_TOP - DECK, pitch: 0.014 });
  // Where its own rear sight is bolted, taken off for the rail's, and its two knobs.
  b.slab("sightBase", KIT_BLACK, [[-0.2811, 0.0745], [-0.2811, 0.0813], [-0.2732, 0.0864], [-0.2007, 0.087], [-0.1956, 0.0819], [-0.1956, 0.0752]], 0.036, 0.002);
  pins(STEEL, 0.0115, 0.0205, [[-0.2676, 0.0805], [-0.2102, 0.081]]);
  // The latch plate down the right side, held by a wire over two studs.
  b.slab("coverPlate", KIT_BLACK, [
    [-0.2583, 0.0533], [-0.181, 0.0702], [-0.1563, 0.0699], [-0.1374, 0.0526], [-0.1169, 0.0528], [-0.0944, 0.0704], [-0.0784, 0.0697], [-0.0545, 0.0549], [-0.0545, 0.0488], [-0.0657, 0.0408], [-0.2583, 0.0401],
  ], 0.0022, 0.0007, 0.0312);
  for (const at of [580, 888]) b.pin("coverStud", STEEL, 0.0105, 0.0055, 0.0318, 0.0612, at === 580 ? -0.1698 : -0.0831);
  b.slab("coverWire", STEEL, [[-0.1796, 0.0629], [-0.1281, 0.0589], [-0.0741, 0.0632], [-0.0741, 0.0615], [-0.1281, 0.0569], [-0.1796, 0.0613]], 0.0016, 0, 0.0332);
  pins(STEEL, 0.0124, 0.0325, [[-0.2794, 0.0655], [0.0659, 0.0669]]);
  // The hinge's two spring ears, under the rail's line and no higher.
  both("coverEar", KIT_BLACK, [[0.0783, 0.0718], [0.0783, 0.0858], [0.0805, 0.0915], [0.0836, 0.0909], [0.0904, 0.0719]], 0.004, 0.0008, 0.018);
  b.slab("hingeBlock", BODY, [[0.053, 0.0502], [0.0763, 0.0717], [0.1103, 0.0709], [0.1103, 0.0422], [0.053, 0.0417]], 0.054, 0.002);

  // --- the feed tray, on the left: a flap over it, a lip under it, and the belt
  // lying across the one and under the other ---
  b.slab("trayMouth", SUNK, pad(-0.0387, 0.0783, 0.0387, 0.0618, 0.001), 0.004, 0, -0.0305);
  b.slab("trayFlap", KIT_BLACK, [[-0.0432, 0.0607], [-0.0432, 0.0781], [-0.0387, 0.0821], [0.0676, 0.0818], [0.0676, 0.061]], 0.029, 0.007, -0.0425);
  for (const z of [1034, 1466]) {
    const at = z === 1034 ? -0.0421 : 0.0794;
    b.slab("trayEnd", KIT_BLACK, [[at - 0.0022, 0.0123], [at + 0.0022, 0.0123], [at + 0.0022, 0.0579], [at - 0.0022, 0.0579]], 0.014, 0.001, -0.0365);
  }
  b.slab("trayLip", KIT_BLACK, [[-0.0404, 0.0143], [-0.0404, 0.0393], [0.0777, 0.0403], [0.0777, 0.0152]], 0.0095, 0.0035, -0.0345);
  // The rifle-magazine well behind the belt, shut.
  b.slab("magwell", KIT_BLACK, [[-0.0314, 0.0113], [0.0687, 0.0121], [0.0687, -0.02], [0.0603, -0.033], [-0.0235, -0.0337], [-0.0314, -0.0208]], 0.0105, 0.003, -0.034);
  b.slab("magwellDoor", STEEL, pad(-0.0151, 0.0524, -0.0288, 0.0033, 0.004), 0.0012, 0, -0.0394);

  // --- right flank: the charging handle at the front of its channel, the link
  // chute over it and the port's cover under it ---
  b.slab("linkMouth", SUNK, pad(-0.0359, 0.0496, 0.0331, 0.0528, 0.001), 0.004, 0, 0.0295);
  b.slab("linkChute", STEEL, pad(-0.0258, -0.0038, 0.03, 0.0365, 0.001), 0.007, 0.001, 0.032);
  b.slab("chArm", STEEL, [
    [-0.0553, 0.0451], [-0.0415, 0.0452], [-0.0398, 0.032], [-0.0325, 0.0236], [0.0243, 0.0241], [0.0305, 0.0278], [0.0687, 0.0281], [0.0749, 0.0234], [0.0749, 0.0121], [0.0687, 0.0076], [0.0305, 0.0089], [0.0243, 0.0134], [-0.0559, 0.0119],
  ], 0.0075, 0.0015, 0.0362);
  b.pin("chKnob", KIT_BLACK, 0.0205, 0.034, 0.055, 0.0174, 0.0361);
  b.pin("chBore", SUNK, 0.0118, 0.0345, 0.0552, 0.0174, 0.0361);
  b.slab("portCover", KIT_BLACK, [
    [-0.0494, -0.0108], [-0.039, -0.0012], [-0.0314, 0.0017], [0.044, 0.0023], [0.0524, -0.0033], [0.0805, -0.0025], [0.0862, -0.0069], [0.0862, -0.0266], [0.0805, -0.0311], [-0.0404, -0.0307], [-0.0494, -0.0238],
  ], 0.0024, 0.0008, 0.0308);
  b.slab("portCoverRib", STEEL, [[-0.0398, -0.0136], [-0.0095, -0.0111], [0.0187, -0.0176], [0.0755, -0.0143], [0.0755, -0.0171], [0.0187, -0.0207], [-0.0095, -0.0142], [-0.0398, -0.0166]], 0.0018, 0, 0.0322);

  // --- trigger group ---
  b.slab("trigHousing", POLYMER, [
    [-0.2592, -0.0401], [-0.0404, -0.0389], [-0.0398, -0.0726], [-0.1248, -0.0741], [-0.2232, -0.0744], [-0.2339, -0.0646], [-0.2592, -0.0637],
  ], 0.0505, 0.0025);
  // The front pin's lug, let down from the receiver on each side.
  both("trigLug", KIT_BLACK, [[-0.0798, -0.0279], [-0.0494, -0.0283], [-0.0387, -0.0349], [-0.0286, -0.0416], [-0.0286, -0.0461], [-0.0387, -0.0473], [-0.0477, -0.0507], [-0.0511, -0.0704], [-0.077, -0.0718], [-0.0798, -0.0561]], 0.0045, 0.0012, 0.0268);
  pins(SUNK, 0.0168, 0.0293, [[-0.0663, -0.0593]]);
  pins(STEEL, 0.0165, 0.0268, [[-0.165, -0.0567]]);
  pins(SUNK, 0.0095, 0.0271, [[-0.165, -0.0567]]);
  pins(STEEL, 0.0092, 0.0262, [[-0.1318, -0.0632]]);
  pins(SUNK, 0.0058, 0.026, [[-0.0986, -0.0618], [-0.1318, -0.0458]]);
  // The guard: a strap, wide enough for a glove.
  b.slab("guard", KIT_BLACK, [
    [-0.1306, -0.0735], [-0.1311, -0.1124], [-0.1262, -0.1198], [-0.1045, -0.1312], [-0.0991, -0.1316], [-0.0664, -0.1277], [-0.0523, -0.1192], [-0.044, -0.1019], [-0.0452, -0.0729],
  ], 0.0185, 0.0006, 0, b.frame, [[
    [-0.1252, -0.0769], [-0.1257, -0.1109], [-0.1217, -0.116], [-0.1025, -0.1265], [-0.0991, -0.1267], [-0.0681, -0.1232], [-0.0558, -0.1158], [-0.0489, -0.1004], [-0.0509, -0.0764],
  ]]);
  b.slab("trigger", METAL, [
    [-0.1173, -0.072], [-0.0725, -0.0716], [-0.0917, -0.086], [-0.0986, -0.0937], [-0.0993, -0.1028], [-0.0969, -0.1134], [-0.0893, -0.1214], [-0.0952, -0.1203], [-0.105, -0.1142], [-0.1109, -0.1044], [-0.1148, -0.0901],
  ], 0.0095, 0.001);

  // --- grip: wide at the foot, nine ribs round it, level with the ground rather
  // than square to the grip ---
  const gripPivot = b.pivot("gripPivot", 0, GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake);
  b.upright("grip", POLYMER, [
    spanRing(-0.1448, 0.038, -0.026, -0.04),
    spanRing(-0.139, 0.044, 0.004, -0.0397),
    spanRing(-0.1318, 0.047, 0.04, -0.039),
    spanRing(-0.1222, 0.048, 0.0531, -0.038),
    spanRing(-0.116, 0.048, 0.0514, -0.0373),
    spanRing(-0.1083, 0.0468, 0.0421, -0.0364),
    spanRing(-0.1017, 0.0458, 0.0388, -0.0357),
    spanRing(-0.08, 0.0448, 0.0366, -0.0335),
    spanRing(-0.06, 0.0438, 0.0348, -0.0323),
    spanRing(-0.045, 0.0432, 0.0336, -0.0296),
    spanRing(-0.0305, 0.0425, 0.0324, -0.0306),
    spanRing(-0.0213, 0.042, 0.0321, -0.0367),
    spanRing(-0.0169, 0.041, 0.0318, -0.0471),
    spanRing(-0.0135, 0.0395, 0.0314, -0.0639),
    spanRing(0.004, 0.037, 0.026, -0.05),
  ], gripPivot);
  // Its top, square to the housing and let up into it.
  b.slab("gripTop", POLYMER, [
    [-0.2152, -0.0663], [-0.2152, -0.0727], [-0.2108, -0.0764], [-0.2037, -0.0803], [-0.1965, -0.0888], [-0.1946, -0.0987], [-0.1857, -0.1129], [-0.1321, -0.1124], [-0.1299, -0.0981], [-0.1294, -0.0657],
  ], 0.043, 0.006);
  const [ribFrontTop, ribFrontFoot, ribBackTop, ribBackFoot] = [-0.138, -0.1616, -0.2118, -0.2492];
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const y = -0.1273 + (-0.1868 - -0.1273) * t;
    const z0 = ribBackTop + (ribBackFoot - ribBackTop) * t;
    const z1 = ribFrontTop + (ribFrontFoot - ribFrontTop) * t;
    b.slab("gripRib", POLYMER, pad(z0, z1, y - 0.0016, y + 0.0016, 0.0008), 0.0474 + t * 0.0028, 0.0008);
  }

  // --- stock: the wrist up to the receiver, the square butt, and a strap over the
  // top of it to steady the gun by on the ground ---
  const COMB: readonly ProfilePoint[] = [[-0.6214, 0.0414], [-0.5713, 0.0382], [-0.5207, 0.0329], [-0.5095, 0.0274], [-0.4996, 0.0182], [-0.4898, 0.0056], [-0.4799, -0.0013], [-0.4673, -0.004], [-0.4546, -0.0034]];
  const TOE: readonly ProfilePoint[] = [[-0.4476, -0.0731], [-0.4572, -0.0796], [-0.4617, -0.0909], [-0.4611, -0.1035], [-0.4538, -0.1147], [-0.4543, -0.1232], [-0.4588, -0.1294], [-0.4673, -0.1311], [-0.6225, -0.1391]];
  b.slab("stock", POLYMER, [...COMB, [-0.442, -0.001], [-0.442, -0.0716], ...TOE], 0.047, 0.009);
  // The wrist, lofted along the gun: it widens to the receiver, whose back is
  // open behind anything narrower.
  const wrist = b.pivot("wrist", 0, 0, 0, Math.PI / 2);
  const rib = (z: number, top: number, foot: number, w: number) => spanRing(z, w, -foot, -top, 0.3);
  b.upright("wrist", POLYMER, [
    rib(-0.4729, -0.0079, -0.0703, 0.0455),
    rib(-0.442, -0.0017, -0.0723, 0.0478),
    rib(-0.4167, 0.0053, -0.0672, 0.0445),
    rib(-0.3942, 0.0092, -0.0625, 0.0435),
    rib(-0.3717, 0.0143, -0.0588, 0.045),
    rib(-0.3576, 0.0208, -0.0582, 0.0485),
    rib(-0.3407, 0.032, -0.0582, 0.0535),
    rib(-0.3194, 0.0455, -0.0585, 0.0585),
    rib(-0.2867, 0.0455, -0.0585, 0.0585),
  ], wrist);
  b.slab("butt", POLYMER, [
    [-0.6186, 0.04], [-0.5713, 0.0368], [-0.5235, 0.0318], [-0.5117, 0.026], [-0.4982, 0.0087], [-0.4858, -0.0137], [-0.4757, -0.0418], [-0.4678, -0.0698], [-0.4656, -0.0909], [-0.4617, -0.1092], [-0.4617, -0.1215], [-0.469, -0.1289], [-0.6197, -0.1371],
  ], 0.0605, 0.012);
  b.slab("stockCollar", STEEL, [[-0.3222, 0.059], [-0.3149, 0.0607], [-0.3104, 0.0383], [-0.3036, 0.0074], [-0.2974, -0.0179], [-0.2845, -0.0521], [-0.2884, -0.0566], [-0.2935, -0.0516], [-0.3053, -0.0123], [-0.3171, 0.0354]], 0.0665, 0.0012);
  b.slab("buttPlate", STEEL, [[-0.6242, 0.0363], [-0.6093, 0.0415], [-0.6135, 0.0288], [-0.6163, -0.1374], [-0.6225, -0.1352], [-0.6281, -0.1274]], 0.052, 0.0015);
  b.slab("buttPad", RUBBER, [[-0.6416, 0.0081], [-0.6225, 0.0082], [-0.6214, -0.1341], [-0.6315, -0.1313], [-0.636, -0.1218], [-0.6383, -0.0712]], 0.047, 0.002);
  for (let i = 0; i < 13; i++) b.box("padRib", RUBBER, 0.043, 0.0048, 0.005, 0, 0.0033 - i * 0.0103, -0.6405 + i * 0.0004);
  b.slab("shoulderRest", STEEL, [
    [-0.6506, 0.0378], [-0.6428, 0.0511], [-0.6287, 0.0554], [-0.6242, 0.0616], [-0.6183, 0.0653], [-0.6118, 0.0623], [-0.6073, 0.0556], [-0.6051, 0.0415], [-0.6163, 0.0398], [-0.6242, 0.0352], [-0.6332, 0.0076], [-0.6416, 0.0075], [-0.645, 0.0159], [-0.6512, 0.0285],
  ], 0.03, 0.002, 0, b.frame, [round(-0.6183, 0.0551, 0.0052, 10)]);
  both("restWire", KIT_BLACK, [[-0.6298, 0.0363], [-0.6253, 0.0363], [-0.6253, -0.1245], [-0.6219, -0.1329], [-0.6259, -0.1347], [-0.6298, -0.1263]], 0.0035, 0.0006, 0.0262);

  // --- handguard: deep at the back, cut away in front, and the edge of the cut
  // rolled over. The legs of the bipod fold back into it ---
  b.slab("frontPlate", BODY, [
    [0.1013, 0.0286], [0.4, 0.0299], [0.4095, 0.0221], [0.414, 0.0103], [0.414, -0.0347], [0.2883, -0.0435], [0.1013, -0.045],
  ], 0.047, 0.0015);
  pins(SUNK, 0.0142, 0.0242, [[0.3797, -0.0113], [0.3944, -0.0264]]);
  pins(STEEL, 0.0165, 0.0252, [[0.3938, 0.0209]]);
  pins(SUNK, 0.0092, 0.0256, [[0.3938, 0.0209]]);
  b.slab("handguard", POLYMER, [
    [0.1084, 0.0295], [0.3432, 0.0294], [0.3572, 0.0265], [0.3657, 0.0195], [0.3699, 0.01], [0.3724, 0.0002], [0.3707, -0.0159], [0.3671, -0.021], [0.2982, -0.0215], [0.2869, -0.0244], [0.2763, -0.0352], [0.2723, -0.047], [0.2715, -0.0738], [0.2673, -0.0775], [0.1295, -0.0786], [0.1227, -0.0657], [0.1188, -0.0573], [0.1126, -0.052], [0.0907, -0.0499], [0.0907, 0.0032], [0.1084, 0.0048],
  ], 0.068, 0.006);
  b.slab("guardRoll", POLYMER, [
    [0.2526, -0.0759], [0.2532, -0.036], [0.2594, -0.0204], [0.2734, -0.0077], [0.2903, -0.0013], [0.3713, -0.0001], [0.3696, -0.0193], [0.3657, -0.0216], [0.2982, -0.0221], [0.2875, -0.025], [0.2768, -0.0358], [0.2729, -0.0476], [0.2718, -0.0741], [0.2673, -0.0777], [0.2549, -0.0778],
  ], 0.0765, 0.005);
  b.slab("guardFloor", KIT_BLACK, [[0.0923, -0.0519], [0.2875, -0.0419], [0.2875, -0.0773], [0.1058, -0.0776], [0.1047, -0.0641], [0.0923, -0.0631]], 0.05, 0.002);
  // The M249's, ribbed along its length.
  for (const [z0, z1, y] of [
    [0.1244, 0.2701, -0.0019],
    [0.1115, 0.2464, -0.0227],
    [0.1115, 0.2419, -0.0435],
    [0.1323, 0.2419, -0.0621],
  ] as const) both("guardRib", POLYMER, pad(z0, z1, y - 0.0026, y + 0.0026, 0.0018), 0.0028, 0.0012, 0.0345);

  // --- the barrel, its clamp, and the shield over it ---
  b.tube("barrel", STEEL, 0.0337, 0.0337, 0.36, 0, BORE_Y, 0.2872);
  b.slab("barrelClamp", STEEL, [[0.1084, 0.0281], [0.1075, 0.0551], [0.1188, 0.062], [0.1328, 0.0615], [0.1421, 0.0503], [0.157, 0.049], [0.1626, 0.0392], [0.1626, 0.0286]], 0.0385, 0.003);
  b.tube("handleCollar", STEEL, 0.0235, 0.0235, 0.0372, 0, 0.074, 0.1317);
  b.tube("handleCap", KIT_BLACK, 0.0265, 0.0265, 0.0085, 0, 0.074, 0.1086);
  const { crown, z0, z1 } = SHIELD;
  run("shieldCrown", BODY, [[SHIELD.shoulder[0][0], crown], [SHIELD.shoulder[0][0], crown - 0.003]], z0, z1, 0);
  for (const side of [-1, 1]) b.slab("shieldSide", BODY, [[z0, 0.03], [z1, 0.03], [z1, 0.0505], [z0, 0.0505]], 0.003, 0, side * 0.021);
  b.slab("shieldDark", SUNK, [[z0 + 0.002, 0.031], [z1 - 0.002, 0.031], [z1 - 0.002, 0.0588], [z0 + 0.002, 0.0588]], 0.0235, 0.005);
  const ventZ = [0.3754, 0.3535, 0.331, 0.309, 0.2727, 0.2505, 0.2277, 0.206];
  for (const side of [-1, 1]) {
    // The shoulder is flat, and drawn in the frame of its own slope.
    const [[xTop, yTop], [xFoot, yFoot]] = SHIELD.shoulder;
    const half = Math.hypot(xFoot - xTop, yTop - yFoot) / 2;
    const slope = b.pivot("shieldShoulder", (side * (xTop + xFoot)) / 2, (yTop + yFoot) / 2, 0, 0);
    slope.rotation.z = -side * Math.atan2(xTop - xFoot, yTop - yFoot);
    b.slab("shieldShoulder", BODY, [[z0, -half], [z1, -half], [z1, half], [z0, half]], 0.003, 0, -side * 0.0015, slope,
      ventZ.map((z) => round(z, 0, 0.0074, 10)));
  }
  for (const z of ventZ) {
    b.slab("shieldVent", SUNK, pad(z - 0.0062, z + 0.0062, crown - 0.0004, crown + 0.0004, 0), 0.0085, 0);
  }

  // --- carry handle, folded down the right: over the barrel is where
  // `RAIL_REACH` forbids it, and the left is the belt's ---
  const handle = b.pivot("carryHandle", 0, 0.074, 0, 0);
  handle.rotation.z = -1.83;
  const up = 0.074;
  const rod: readonly ProfilePoint[] = [
    [0.1497, 0.069], [0.1497, 0.0774], [0.2088, 0.0784], [0.2144, 0.0802], [0.2217, 0.0926], [0.2251, 0.1044], [0.2268, 0.1241], [0.2352, 0.1242], [0.2341, 0.1034], [0.2307, 0.0899], [0.2223, 0.0746], [0.2127, 0.0695],
  ];
  b.slab("handleRod", STEEL, rod.map(([z, y]): ProfilePoint => [z, y - up]), 0.0095, 0.002, 0, handle);
  const hold = b.pivot("handleGrip", 0, 0.0998 - 0.0025, 0.0985, 1.875, handle);
  b.upright("handleGrip", KIT_BLACK, [0, 0.006, 0.02, 0.034, 0.048, 0.062, 0.076, 0.09, 0.104, 0.118, 0.132, 0.139].map((y, i) => {
    const d = i === 0 || i === 11 ? 0.026 : i % 2 ? 0.0325 : 0.0285;
    return spanRing(y, d, d / 2, -d / 2, 0.29);
  }), hold);

  // --- gas block: the barrel through the top of it, the cylinder through the foot,
  // the front sight's tower on it ---
  const gasY = -0.0244;
  b.tube("blockRing", STEEL, 0.0394, 0.0394, 0.054, 0, BORE_Y, 0.4883);
  b.slab("block", STEEL, [[0.4754, 0.0136], [0.5158, 0.014], [0.517, 0.0027], [0.5142, -0.0114], [0.5142, -0.0367], [0.4776, -0.037], [0.4776, -0.0117], [0.4754, 0.0024]], 0.0235, 0.002);
  b.tube("blockFoot", STEEL, 0.0268, 0.0268, 0.0375, 0, gasY, 0.4955);
  b.slab("tower", STEEL, [[0.4821, 0.0401], [0.4821, 0.0609], [0.4905, 0.0745], [0.4934, 0.088], [0.5192, 0.0882], [0.5192, 0.0404]], 0.0185, 0.0015, 0, b.frame, [
    round(0.5018, 0.0639, 0.0062, 10),
  ]);
  b.slab("towerHead", STEEL, [[TOWER_Z - 0.019, DECK - 0.0065], [TOWER_Z + 0.019, DECK - 0.0065], [TOWER_Z + 0.019, DECK], [TOWER_Z - 0.019, DECK]], 0.0235, 0.001);
  b.pin("towerPin", KIT_BLACK, 0.0098, 0.0215, 0, 0.0397, 0.4976);
  b.picatinny("towerRail", 0, DECK, TOWER_Z - 0.014, 3, { width: 0.034, height: RAIL_TOP - DECK, pitch: 0.014 });
  b.tube("regulator", KIT_BLACK, 0.0282, 0.0282, 0.026, 0, gasY, 0.5277);
  b.tube("regulatorHead", KIT_BLACK, 0.0438, 0.0438, 0.0145, 0, gasY, 0.5462);
  b.tube("regulatorFace", SUNK, 0.0262, 0.0262, 0.0155, 0, gasY, 0.5465);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.box("regulatorCog", KIT_BLACK, 0.0085, 0.003, 0.0145, Math.sin(a) * 0.0222, gasY + Math.cos(a) * 0.0222, 0.5462, b.frame, -a);
  }
  b.tube("gasTube", STEEL, 0.031, 0.031, 0.05, 0, -0.0222, 0.4652);
  b.tube("gasCollar", STEEL, 0.0478, 0.0478, 0.0298, 0, -0.0213, 0.4425);
  for (const [z, d] of [[0.4635, 0.0442], [0.468, 0.0402], [0.4725, 0.0446]] as const) b.tube("gasRing", KIT_BLACK, d, d, 0.0042, 0, -0.0227, z);
  b.slab("frontPost", BODY, [[0.4169, 0.0182], [0.4281, 0.0183], [0.4281, -0.0362], [0.4107, -0.0364], [0.4107, -0.0066], [0.4169, -0.0037]], 0.04, 0.0008);

  // --- in front of it ---
  b.tube("barrelFront", STEEL, 0.0208, 0.0242, 0.145, 0, BORE_Y, 0.5872);
  b.tube("barrelWaist", STEEL, 0.0162, 0.0208, 0.0606, 0, BORE_Y, 0.6896);
  b.tube("barrelFlare", STEEL, 0.0262, 0.0162, 0.0305, 0, BORE_Y, 0.7347);
  b.tube("hiderCollar", STEEL, 0.0274, 0.0274, 0.036, 0, BORE_Y, 0.7678);
  for (const z of [0.764, 0.777]) b.tube("hiderGroove", SUNK, 0.028, 0.028, 0.0024, 0, BORE_Y, z);
  b.tube("hiderCore", SUNK, 0.0172, 0.0172, 0.031, 0, BORE_Y, 0.801);
  b.shell("hiderStrut", STEEL, 0.0206, 0.0036, 0.0262, BORE_Y, 0.7985, 6, Math.PI / 6, 0.62);
  b.shell("hiderCrown", STEEL, 0.0206, 0.0036, MUZZLE_Z - 0.8112, BORE_Y, (MUZZLE_Z + 0.8112) / 2, 12);

  // --- bipod, folded back into the handguard, black on every finish, and the
  // tripod's lug beside it ---
  b.slab("bipodYoke", KIT_BLACK, [[0.4264, -0.0408], [0.4585, -0.0405], [0.459, -0.0624], [0.4534, -0.0709], [0.4489, -0.0884], [0.4309, -0.0885], [0.4253, -0.0796], [0.4247, -0.0571]], 0.034, 0.0025);
  b.pin("bipodPin", STEEL, 0.0112, 0.0372, 0, -0.0804, 0.4374);
  both("bipodLeg", KIT_BLACK, [[0.4388, -0.0637], [0.4388, -0.0783], [0.2869, -0.0762], [0.2869, -0.0616]], 0.0102, 0.0015, 0.0178);
  for (const z of [0.4079, 0.3769, 0.3094]) both("legSlot", SUNK, pad(z - 0.0115, z + 0.0115, -0.0742, -0.0697, 0.0012), 0.0012, 0, 0.0228);
  both("tripodLug", STEEL, round(0.3395, -0.0525, 0.0238), 0.011, 0.002, 0.0265, [round(0.3395, -0.0525, 0.0104, 10)]);
  b.pin("slingPin", STEEL, 0.0162, 0.036, 0, -0.0554, 0.4022);

  // The rails the pouch slides onto stay on the WEAPON: a reload that took them
  // away would leave nothing for the fresh one to hang from.
  both("pouchRail", STEEL, [[-0.0201, -0.0393], [0.0608, -0.0386], [0.0608, -0.0442], [0.0541, -0.0454], [-0.0123, -0.046], [-0.0201, -0.0449]], 0.004, 0.0008, 0.018);

  // The LMG itself is finished. Merge it before any optic is built, so a
  // sight's parts can never end up inside the weapon's colour groups.
  const meshes: ViewSegment[] = b.merge("lmg", root);

  // --- the pouch and its belt: a container, not a magazine ---
  // It is this weapon's `magazine`, merged into a joint of its own so the
  // reload can drop it — and the BELT goes with it rather than staying behind,
  // because a belt is fed from the pouch it is folded in. Swapping the container
  // and leaving a run of brass hanging out of the feed would be a reload that
  // loaded nothing.
  const magazine = b.joint(`${prefix}_magazine`, root);
  const { x: px, z0: back, z1: face } = POUCH;
  const grown = (by: number): HalfSection => POUCH_HALF.map(([x, y]) => [x + by, y > -0.08 ? y : y - by]);
  run("pouch", CLOTH, POUCH_HALF, back + 0.003, face - 0.003, 0.007, px);
  // Bound round both faces, and the zip behind the front one.
  run("pouchBinding", KIT_BLACK, grown(0.0022), back, back + 0.0085, 0.003, px);
  run("pouchBinding", KIT_BLACK, grown(0.0022), face - 0.0085, face, 0.003, px);
  run("pouchZipTape", KIT_BLACK, grown(0.0012), face - 0.026, face - 0.0085, 0.001, px);
  run("pouchZip", SUNK, grown(0.0022), face - 0.0195, face - 0.0155, 0.0008, px);
  b.slab("zipPull", STEEL, [[face - 0.021, -0.093], [face - 0.014, -0.093], [face - 0.0152, -0.118], [face - 0.0198, -0.118]], 0.004, 0.001, px - 0.092);
  // The stiff collar it hangs by, the band stitched to it and the snaps through that.
  run("pouchCollar", KIT_BLACK, [[0.078, -0.047], [0.0835, -0.053], [0.0835, -0.075]], back - 0.001, face + 0.001, 0.004, px);
  run("pouchBand", CLOTH, [[0.086, -0.066], [0.0885, -0.0885]], back - 0.0022, face + 0.0022, 0.003, px);
  for (const x of [-0.055, 0, 0.055]) {
    b.tube("snap", SUNK, 0.0125, 0.0125, 0.0024, px + x, -0.0775, face + 0.003);
    b.tube("snap", SUNK, 0.0125, 0.0125, 0.0024, px + x, -0.0775, back - 0.003);
  }
  for (const z of [0.002, 0.04]) b.pin("snapSide", SUNK, 0.0125, 0.1802, px, -0.0775, z);
  // The guide that turns the belt out of the collar and up.
  b.slab("beltGuide", KIT_BLACK, [[-0.022, -0.062], [0.05, -0.062], [0.046, -0.0395], [-0.018, -0.0395]], 0.0035, 0.001, -0.0622);

  // --- the belt: 5.56, a link round each, twelve millimetres apart ---
  BELT.forEach(([x, y], i) => {
    const along = (name: string, color: string, dFront: number, dRear: number, from: number, to: number) =>
      b.tube(name, color, dFront, dRear, to - from, x, y, ROUND_Z + (from + to) / 2);
    along("caseRim", BRASS, 0.0133, 0.0133, 0, 0.0022);
    along("caseGroove", SUNK, 0.0112, 0.0112, 0.0022, 0.0038);
    along("case", BRASS, 0.0126, 0.0134, 0.0038, 0.0504);
    along("caseShoulder", BRASS, 0.0091, 0.0126, 0.0504, 0.0548);
    along("caseNeck", BRASS, 0.0089, 0.0091, 0.0548, 0.0626);
    along("bullet", COPPER, 0.0055, 0.008, 0.0626, 0.0732);
    along("bulletTip", COPPER, 0.0016, 0.0055, 0.0732, 0.0804);
    along("link", KIT_BLACK, 0.0153, 0.0153, 0.0125, 0.0305);
    along("linkFront", KIT_BLACK, 0.0148, 0.0148, 0.0385, 0.0445);
    if (i === 0) return;
    // What joins it to the round above.
    const [ax, ay] = BELT[i - 1];
    const web = b.box("linkWeb", KIT_BLACK, 0.0045, 0.0125, 0.0062, (x + ax) / 2 - 0.0048, (y + ay) / 2, ROUND_Z + 0.0345);
    web.rotation.z = Math.atan2(x - ax, ay - y);
  });
  meshes.push(...b.merge("lmgBox", magazine));

  // Every colour group the WEAPON itself merged, taken before the optics are
  // built so a finish can never reach one — see `WeaponBuild.takeFinish`.
  const finish = b.takeFinish();

  const optics = buildOptics(b, MOUNT, prefix);
  meshes.push(...optics.meshes);

  return {
    root,
    muzzle: new Vector3(0, BORE_Y, MUZZLE_Z),
    // The port on the right of the receiver. The links and the brass leave
    // there together as far as the eye is concerned: there is one brass pool
    // and it throws casings.
    ejectPort: new Vector3(0.035, -0.0155, 0.0187),
    trigger: TRIGGER,
    grip: { hand: GRIP_HAND, elbow: GRIP_ELBOW, hold: onPistolGrip(GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake, TRIGGER) },
    support: { elbow: SUPPORT_ELBOW, hold: underHandguard(-0.038, 0.185, 0.05) },
    magazine,
    // An M249 fires from an OPEN bolt and does not hold it back on the last
    // link, so a belt run dry leaves the bolt forward and it has to be charged
    // — by the FIRING hand, because the handle is on the right flank
    // (`chArm` above) and the left is carrying the belt.
    reload: {
      style: "belt",
      action: {
        kind: "handle",
        arm: "trigger",
        hand: new Vector3(0.062, 0.0174, 0.0465),
        pull: new Vector3(0, 0, -0.105),
      },
    },
    finish,
    sights: { kind: "fitted", assemblies: optics.sights },
    meshes,
  };
}
