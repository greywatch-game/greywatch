/**
 * CarbineModel.ts — Builds the bullpup burst carbine, a FAMAS F1 measured off a
 * scale drawing and photographs of the real one, and hangs the optics off the
 * rail between the walls of its carry handle.
 * Returns WeaponParts, exactly as the other builders do: all of them are
 * interchangeable to everything above them, which is what lets `ViewModel`
 * carry any one.
 * Invariants: assembled at the origin with the root at identity and merged
 * before it is moved — `weaponKit.ts` owns that contract and the primitives.
 * The optics are `optics.ts`'s, built against `MOUNT` rather than re-tuned.
 * Never: a height authored by eye. What a FAMAS drawn from memory gets wrong is
 * both ends of it: the handle too low over the bore, and the butt and the grip
 * too deep under it (`docs/weapons.md`, "The carbine").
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
  METAL,
  POLYMER,
  RUBBER,
  spanRing,
  WeaponBuild,
  type WeaponParts,
} from "./weaponKit";
import type { Joint } from "./rigJoints";
import type { ViewSegment, ViewTree } from "./viewTree";

/** The barrel's and the bipod's parkerised steel, the same on every finish: a shade up from `KIT_BLACK`. */
const STEEL = "#2f3339";

/**
 * Top face of the rail, 99 mm over the bore. It is tall because a FAMAS is: the
 * handle's walls stand 93 mm over the barrel at the back and 86 at the front, and
 * the army's own rail for an optic is dropped between them and stands proud.
 */
const RAIL_TOP = 0.125;

/** The foot of the rail's teeth, level with the walls at the back of the handle. */
const DECK = 0.1165;

/**
 * **The BORE, which is not y = 0 here.** `SniperModel` is the precedent
 * (`weaponKit.ts`'s `bolt` field states the rule): a barrel is screwed into a
 * CHAMBER, and the chamber is whatever the ejection port is cut into. Everything
 * on the barrel and both landmarks `WeaponParts` hands back are written against
 * this and nothing against zero.
 */
const BORE = -0.014;

/**
 * Where the carbine offers its rail: along the handle. The irons stand on it
 * rather than down in the handle where the FAMAS keeps its own — the rail is the
 * one place `optics.ts` can put them — and the optic a little ahead of the
 * handle's middle, which leaves the stock behind the sight where a face goes.
 */
const MOUNT: OpticMount = {
  railTop: RAIL_TOP,
  mountZ: 0.04,
  // No further forward: the foot of the folded leaf is then in front of the near
  // plane behind the reflex, a plank across the bottom of the picture.
  ironRearZ: -0.14,
  ironFrontZ: 0.222,
  // The rail ends at 0.242 and nothing forward of it stands as high.
  reach: 0.205,
};

/** The two walls of the carry handle: how far out each stands, and how thick it is. */
const WALL = { x: 0.0243, thick: 0.0095 } as const;

/** The middle of the trigger's face, where the firing finger's pad lies. */
const TRIGGER = new Vector3(0, -0.0789, -0.0403);
/** The grip's pivot: under the web of the hand. */
const GRIP_AT = { y: -0.0617, z: -0.1018, rake: 0.38 } as const;
/**
 * The firing hand, which a reload turns the weapon about, and each arm's
 * elbow, in weapon-local units. The trigger hand is well forward of the
 * magazine — that is what a bullpup IS — and the support hand is under the
 * handguard, among its finger notches.
 */
const GRIP_HAND = new Vector3(0.02, -0.128, -0.13);
const GRIP_ELBOW = new Vector3(0.26, -0.523, -0.5);
const SUPPORT_ELBOW = new Vector3(-0.3, -0.51, -0.14);

/** One half of a section seen from the muzzle, top to bottom, `[x, y]`; the other is its mirror. */
type HalfSection = readonly (readonly [number, number])[];

/** The shell over the action, under the handle: narrow on top, and flared to the seam it shares with the handguard. */
const COVER: HalfSection = [
  [0.0225, 0.0278],
  [0.0297, 0.0225],
  [0.0305, 0.004],
  [0.0335, -0.0035],
  [0.0335, -0.0138],
];

/** Letters in strokes on a 1 by 1.4 cell, `[x0, y0, x1, y1]` from its foot, for the marking. */
const GLYPHS: Record<"F" | "A" | "M" | "S" | "-", readonly (readonly [number, number, number, number])[]> = {
  F: [[0, 0, 0, 1.4], [0, 1.4, 1, 1.4], [0, 0.7, 0.8, 0.7]],
  A: [[0, 0, 0.5, 1.4], [1, 0, 0.5, 1.4], [0.2, 0.45, 0.8, 0.45]],
  M: [[0, 0, 0, 1.4], [0, 1.4, 0.5, 0.6], [0.5, 0.6, 1, 1.4], [1, 1.4, 1, 0]],
  S: [[1, 1.4, 0, 1.4], [0, 1.4, 0, 0.7], [0, 0.7, 1, 0.7], [1, 0.7, 1, 0], [1, 0, 0, 0]],
  "-": [[0.15, 0.7, 0.85, 0.7]],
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

/**
 * Builds a cel-styled FAMAS F1. Local +z is the barrel axis, origin over the
 * trigger — the frame every weapon here is built in, so the viewmodel poses any
 * of them with the same numbers.
 *
 * **The layout is the argument**: the action folded into the stock and the
 * magazine BEHIND the firing hand, which changes every line at once. What makes
 * it a FAMAS rather than any bullpup, each of it measured:
 *
 * - **The carry handle**, two walls standing high over the action with a window
 *   through both that shows the world through the weapon, and the charging hook
 *   in the middle of it.
 * - **The butt**, a step up from a low cheek line, faceted at the back.
 * - **The cheek rest**, which folds down over whichever port is not in use: the
 *   left one, for a man firing from the right shoulder, so the flank the player
 *   sees is a cover and the brass leaves on the other.
 * - **The notched handguard**, five bites out of each flank over a flat keel.
 * - **The bipod**, folded back along both sides from a big ratchet at the front.
 * - **The muzzle**, a thin barrel ringed for rifle grenades.
 *
 * Built as the rifle is — sections run along the bore, bevelled profile slabs and
 * contoured lofts, detail at its real scale, controls small and dark — see
 * `docs/weapons.md`'s procedural-models section.
 */
export function buildCarbine(
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
): WeaponParts {
  const root = view.joint(`${prefix}_carbine`, parent);
  const b = new WeaponBuild(mats, prefix, view, root);
  b.paint("kitBlack", KIT_BLACK, false, "polymer");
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

  // --- the carry handle: two walls, each one profile up the rear post, along the
  // bar and down the front post, with the window between them ---
  both("handle", BODY, [
    [-0.1929, 0.001], [-0.1947, 0.0323], [-0.1904, 0.0961], [-0.1862, 0.1061], [-0.1784, 0.1133], [-0.1683, 0.1162], [0.1147, 0.1097], [0.2478, 0.1068], [0.2601, 0.1028], [0.2687, 0.095], [0.2731, 0.0838], [0.2747, 0.0278], [0.2682, 0.0005],
    [0.2266, 0.0005], [0.2261, 0.0357], [0.2273, 0.0636], [0.221, 0.0726], [0.2132, 0.0797], [0.2053, 0.0826], [0.0745, 0.0797], [-0.1224, 0.0753], [-0.1336, 0.0703], [-0.1403, 0.0625], [-0.1426, 0.0547], [-0.143, 0.001],
  ], WALL.thick, 0.003, WALL.x);
  // The floor of the channel between them, and the rail bolted down into it.
  b.slab("channel", RUBBER, [[-0.1806, 0.0994], [-0.1873, 0.0838], [-0.1493, 0.0838], [0.2176, 0.0905], [0.249, 0.0905], [0.249, 0.0994]], 0.0392, 0);
  b.slab("channelRear", RUBBER, [[-0.1873, 0.0927], [-0.1891, 0.0055], [-0.1493, 0.0055], [-0.1493, 0.0927]], 0.0392, 0);
  b.slab("channelFront", RUBBER, [[0.2311, 0.095], [0.2311, 0.0055], [0.2646, 0.0055], [0.2695, 0.0592], [0.2646, 0.095]], 0.0392, 0);
  b.slab("railBridge", BODY, [[-0.174, 0.096], [-0.174, DECK], [0.243, DECK], [0.243, 0.1], [0.234, 0.093]], 0.029, 0.002);
  b.picatinny("rail", 0, DECK, -0.168, 30, { width: 0.034, height: RAIL_TOP - DECK, pitch: 0.014 });
  // The bosses its bolts go through.
  for (const [z, y, dia] of [[-0.1649, 0.0674, 0.0325], [0.2624, 0.0665, 0.0212]] as const) {
    b.pin("boss", RUBBER, dia, 0.0588, 0, y, z);
    b.pin("bossFace", BODY, dia * 0.84, 0.0596, 0, y, z);
  }
  b.pin("boss", BODY, 0.0268, 0.0604, 0, 0.0249, -0.1654);
  b.pin("bossRing", RUBBER, 0.0186, 0.0612, 0, 0.0249, -0.1654);
  b.pin("bossFace", BODY, 0.0142, 0.062, 0, 0.0249, -0.1654);
  b.pin("bossPin", RUBBER, 0.0064, 0.0628, 0, 0.0249, -0.1654);

  // --- the shell over the action, seen through the window ---
  run("cover", BODY, COVER, -0.1929, 0.2534, 0.0012);
  b.slab("coverNose", BODY, [[0.2512, 0.0301], [0.2682, 0.0267], [0.2673, 0.0005], [0.2512, -0.0165]], 0.0565, 0.002);
  // The slot the charging hook runs in, the hook, and the ladder for grenades.
  b.box("chSlot", RUBBER, 0.0085, 0.001, 0.1521, 0, 0.0279, -0.0419);
  b.slab("chHook", KIT_BLACK, [
    [0.0132, 0.0267], [0.0145, 0.0401], [0.019, 0.0524], [0.027, 0.0621], [0.0353, 0.0663], [0.0373, 0.0627], [0.0302, 0.0587], [0.0252, 0.0513], [0.0257, 0.0446], [0.0302, 0.0363], [0.0333, 0.0267],
  ], 0.0125, 0.0015);
  b.slab("ladderFoot", KIT_BLACK, [[0.1114, 0.0278], [0.1125, 0.0491], [0.1158, 0.0509], [0.1382, 0.0509], [0.1382, 0.0278]], 0.022, 0.0015);
  b.slab("ladder", KIT_BLACK, [[0.1304, 0.0509], [0.2199, 0.0509], [0.2217, 0.0484], [0.2217, 0.0401], [0.2194, 0.0386], [0.1304, 0.0386]], 0.017, 0.0015);
  b.pin("ladderScrew", STEEL, 0.0125, 0.005, 0, 0.0524, 0.1273, "y");

  // The seam it shares with the handguard, dark and closed.
  b.slab("seam", RUBBER, [[-0.194, -0.008], [0.2534, -0.008], [0.2534, -0.0214], [-0.194, -0.0214]], 0.0625, 0);

  // --- the handguard, whose back end is the arch over the firing hand ---
  b.slab("handguard", POLYMER, [
    [0.2606, -0.0176], [0.259, -0.0303], [0.2508, -0.042], [0.2304, -0.0451], [0.2239, -0.0315], [0.2136, -0.0315], [0.2035, -0.046], [0.1877, -0.0464], [0.178, -0.0308], [0.1678, -0.0308], [0.1557, -0.0482], [0.1443, -0.0489],
    [0.134, -0.0303], [0.1237, -0.0303], [0.1114, -0.05], [0.0986, -0.0509], [0.0861, -0.0303], [0.0754, -0.0303], [0.0651, -0.0523], [0.0498, -0.0534], [0.0409, -0.0393], [0.0311, -0.0393], [0.0212, -0.054], [-0.0363, -0.0549], [-0.0777, -0.0549], [-0.1459, -0.0451],
    [-0.1683, -0.0411], [-0.1851, -0.0426], [-0.2052, -0.0505], [-0.2209, -0.0639], [-0.232, -0.0784], [-0.241, -0.0963], [-0.2432, -0.1113], [-0.2551, -0.1169], [-0.2596, -0.0695], [-0.2287, -0.0661], [-0.1929, -0.0149], [-0.0363, -0.0136], [0.0745, -0.0151],
  ], 0.071, 0.004);
  // The keel the notches are cut down to, which slants up to the muzzle.
  b.slab("keel", POLYMER, [
    [0.0196, -0.0527], [0.0364, -0.0666], [0.0879, -0.0688], [0.2176, -0.0679], [0.2575, -0.0447], [0.2575, -0.0281], [0.0196, -0.0281],
  ], 0.049, 0.005);
  b.pin("guardPin", RUBBER, 0.0118, 0.0718, 0, -0.0281, 0.108);

  // --- the bipod, folded: black and steel whatever the carbine is painted ---
  both("bipodHead", STEEL, [
    [0.1595, 0.0211], [0.1729, 0.0211], [0.1953, 0.0301], [0.2087, 0.0345], [0.2199, 0.0357], [0.2311, 0.0312], [0.2382, 0.0222], [0.24, 0.0144], [0.2382, 0.0055], [0.2311, -0.003], [0.2199, -0.0071], [0.2087, -0.0053], [0.193, 0.001], [0.1729, 0.0066], [0.1595, 0.0055],
  ], 0.0085, 0.0025, 0.0362);
  b.pin("bipodBolt", KIT_BLACK, 0.0148, 0.0855, 0, 0.0137, 0.2183);
  b.pin("bipodBoltFace", STEEL, 0.0095, 0.0868, 0, 0.0137, 0.2183);
  both("bipodKnuckle", KIT_BLACK, [[0.1331, 0.0211], [0.1443, 0.0243], [0.1613, 0.0234], [0.1631, 0.0133], [0.1613, 0.0032], [0.1443, 0.0023], [0.1331, 0.0055]], 0.0125, 0.003, 0.0372);
  for (const side of [-1, 1]) {
    b.tube("bipodLeg", KIT_BLACK, 0.0158, 0.0158, 0.279, side * 0.0372, 0.0128, 0.0225);
    for (const x of [0.1009, 0.1223]) b.pin("bipodRivet", STEEL, 0.0068, 0.0025, side * 0.0448, 0.0128, x);
  }
  both("bipodFoot", KIT_BLACK, [
    [-0.1511, 0.0363], [-0.1325, 0.0408], [-0.1309, 0.035], [-0.1332, 0.0305], [-0.1287, 0.0265], [-0.1153, 0.026], [-0.113, 0.0234], [-0.113, -0.0021], [-0.1153, -0.0039], [-0.1287, -0.0044], [-0.1327, -0.0084], [-0.1305, -0.0165], [-0.1332, -0.0183], [-0.1511, -0.0142],
  ], 0.0135, 0.0025, 0.0378);

  // --- the stock ---
  b.slab("stock", POLYMER, [
    [-0.5972, 0.0578], [-0.4764, 0.0569], [-0.4486, 0.0274], [-0.2164, 0.0258], [-0.2142, -0.0091], [-0.2734, -0.0337], [-0.2768, -0.0493], [-0.3517, -0.052], [-0.3674, -0.0679], [-0.4882, -0.0672], [-0.5448, -0.1062], [-0.5448, -0.1165], [-0.5833, -0.1165], [-0.571, -0.0784], [-0.5766, 0.0021], [-0.5878, 0.0294],
  ], 0.07, 0.006);
  // The collar the front half locks into, and the lug with the takedown pin.
  b.slab("collar", POLYMER, [[-0.2173, -0.0142], [-0.2173, 0.0312], [-0.215, 0.0341], [-0.1967, 0.0341], [-0.1936, 0.0301], [-0.1927, -0.0142]], 0.0735, 0.0025);
  b.slab("lug", POLYMER, [
    [-0.2784, -0.0482], [-0.2752, -0.0321], [-0.2168, -0.0091], [-0.1922, -0.0091], [-0.1929, -0.0153], [-0.2287, -0.0661], [-0.2365, -0.0706], [-0.2466, -0.0724], [-0.2589, -0.0702], [-0.2701, -0.0619], [-0.3327, -0.0637], [-0.3361, -0.0587], [-0.3361, -0.0525],
  ], 0.0765, 0.0028);
  for (const [color, dia, half] of [[RUBBER, 0.0318, 0.0386], [POLYMER, 0.0272, 0.0391], [RUBBER, 0.0192, 0.0395], [POLYMER, 0.0148, 0.0399], [RUBBER, 0.0068, 0.0403]] as const) {
    b.pin("takedown", color, dia, half * 2, 0, -0.0471, -0.2448);
  }
  // The butt: a faceted block with the pad on the back of it.
  b.slab("buttBlock", POLYMER, [[-0.603, 0.0569], [-0.5963, 0.0578], [-0.5878, 0.0294], [-0.5766, 0.0021], [-0.571, -0.0784], [-0.5815, -0.1165], [-0.5963, -0.1165], [-0.6068, -0.0091], [-0.607, 0.0117]], 0.0735, 0.006);
  b.slab("buttPad", RUBBER, [[-0.607, 0.0133], [-0.5981, 0.0043], [-0.5862, -0.0834], [-0.5958, -0.1151], [-0.5994, -0.1124], [-0.6101, -0.0113]], 0.0665, 0.0035);
  for (let i = 0; i < 9; i++) {
    b.box("padRib", RUBBER, 0.052, 0.0038, 0.007, 0, -0.0274 - i * 0.0089, -0.6084 + i * 0.0011);
  }
  both("slingLoop", STEEL, [
    [-0.5842, -0.0104], [-0.5797, -0.01], [-0.5692, -0.0191], [-0.5665, -0.0467], [-0.5761, -0.0565], [-0.5804, -0.0538], [-0.5714, -0.0449], [-0.5732, -0.0216], [-0.5811, -0.0144], [-0.5842, -0.0144],
  ], 0.0045, 0.001, 0.0382);
  for (const [z, y] of [[-0.5245, 0.0462], [-0.4781, 0.0363]]) b.pin("buttRivet", RUBBER, 0.0105, 0.0712, 0, y, z);

  // The cheek rest, and the flap of it that is folded down over the left port.
  b.slab("cheek", POLYMER, [[-0.4121, 0.0222], [-0.4121, 0.0375], [-0.4088, 0.0435], [-0.4016, 0.0462], [-0.2332, 0.0462], [-0.2258, 0.0424], [-0.2231, 0.0357], [-0.2231, 0.0222]], 0.0585, 0.005);
  b.slab("flap", POLYMER, [
    [-0.4179, 0.031], [-0.413, 0.036], [-0.234, 0.036], [-0.2292, 0.031], [-0.2292, -0.02], [-0.236, -0.0245], [-0.2826, -0.046], [-0.3746, -0.046], [-0.412, -0.0245], [-0.4179, -0.02],
  ], 0.0058, 0.0018, -0.0372);
  b.slab("flapPanel", POLYMER, pad(-0.3885, -0.2605, -0.0315, 0.0035, 0.007), 0.002, 0.0008, -0.0405);
  b.slab("flapTongue", POLYMER, pad(-0.3396, -0.3073, -0.0748, -0.044, 0.002), 0.0052, 0.0012, -0.0376);
  // The right one, open, with the carrier in it.
  b.slab("port", RUBBER, [[-0.386, -0.0068], [-0.3681, 0.0117], [-0.2399, 0.0122], [-0.2316, 0.0081], [-0.2298, 0.001], [-0.2316, -0.0062], [-0.2399, -0.0106], [-0.3824, -0.0106]], 0.002, 0, 0.0346);
  b.slab("carrier", STEEL, [[-0.3793, -0.0059], [-0.3663, 0.0084], [-0.241, 0.0086], [-0.2347, 0.0055], [-0.2334, 0.001], [-0.2347, -0.0039], [-0.241, -0.0071], [-0.3779, -0.0077]], 0.002, 0.0005, 0.035);
  b.slab("extractor", METAL, [[-0.3696, 0.0039], [-0.3663, 0.0061], [-0.3618, 0.0039], [-0.3562, -0.0051], [-0.3623, -0.0059]], 0.002, 0, 0.0356);

  // --- the lower half of the action: the steel housing the magazine goes up into ---
  b.slab("housing", BODY, [
    [-0.4737, -0.0668], [-0.3674, -0.0675], [-0.3517, -0.0516], [-0.2768, -0.0489], [-0.2596, -0.0695], [-0.2551, -0.1133], [-0.2775, -0.1145], [-0.3305, -0.0787], [-0.3909, -0.0789], [-0.4166, -0.0757],
  ], 0.0655, 0.002);
  let pen = -0.264;
  for (const c of ["F", "A", "-", "M", "A", "S"] as const) {
    const u = 0.0042;
    for (const [x0, y0, x1, y1] of GLYPHS[c]) {
      const [za, ya, zb, yb] = [pen - x0 * u, -0.0742 + y0 * u, pen - x1 * u, -0.0742 + y1 * u];
      const t = 0.0005 / Math.hypot(zb - za, yb - ya);
      const [nz, ny] = [(yb - ya) * t, (za - zb) * t];
      b.slab("mark", METAL, [[za + nz, ya + ny], [zb + nz, yb + ny], [zb - nz, yb - ny], [za - nz, ya - ny]], 0.001, 0, -0.0329);
    }
    pen -= 0.0062;
  }
  // The catch in front of the well, and the mechanism under the butt behind it,
  // with the burst selector hanging out of it.
  b.slab("magCatch", KIT_BLACK, [[-0.256, -0.1111], [-0.2551, -0.1178], [-0.2466, -0.1259], [-0.2347, -0.1259], [-0.2334, -0.1232], [-0.2399, -0.12], [-0.2437, -0.1102]], 0.026, 0.0015);
  b.slab("mechanism", KIT_BLACK, [[-0.5439, -0.1057], [-0.5439, -0.1113], [-0.4166, -0.0769], [-0.4088, -0.0717], [-0.411, -0.0639], [-0.4849, -0.0628]], 0.0615, 0.0025);
  b.slab("burstSel", KIT_BLACK, [[-0.4842, -0.0941], [-0.4786, -0.1093], [-0.4755, -0.1113], [-0.4674, -0.1095], [-0.4614, -0.103], [-0.4491, -0.0986], [-0.4428, -0.093], [-0.4424, -0.0829]], 0.02, 0.0025);

  // --- the trigger, in a loop of bent sheet ---
  b.slab("guard", KIT_BLACK, [
    [-0.0737, -0.054], [-0.0737, -0.0639], [-0.0669, -0.0688], [-0.0692, -0.0818], [-0.066, -0.0941], [-0.0542, -0.1015], [-0.0061, -0.1077], [0.0085, -0.1042], [0.0203, -0.0941], [0.0252, -0.0784], [0.0234, -0.0661], [0.0185, -0.054],
    [0.0132, -0.054], [0.0181, -0.0679], [0.0199, -0.0784], [0.0158, -0.0907], [0.0062, -0.0988], [-0.0061, -0.1019], [-0.0519, -0.0957], [-0.0609, -0.0907], [-0.0638, -0.0818], [-0.0616, -0.067], [-0.0683, -0.0621], [-0.0683, -0.054],
  ], 0.022, 0.001);
  b.slab("trigger", METAL, [
    [-0.0437, -0.054], [-0.0464, -0.0706], [-0.045, -0.0818], [-0.0408, -0.0919], [-0.0367, -0.0961], [-0.0356, -0.0939], [-0.0396, -0.0829], [-0.041, -0.0728], [-0.0374, -0.0639], [-0.0316, -0.054],
  ], 0.0095, 0.001);
  // The fire selector, up in the front of the loop.
  b.slab("selector", KIT_BLACK, [[-0.0083, -0.054], [-0.0159, -0.0639], [-0.0186, -0.0728], [-0.0173, -0.08], [-0.0083, -0.0791], [-0.0047, -0.0675], [0.0073, -0.054]], 0.011, 0.001);

  // --- the grip: three finger grooves, a swell in the back, a rounded heel ---
  const gripPivot = b.pivot("gripPivot", 0, GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake);
  b.upright("grip", POLYMER, [
    spanRing(-0.1455, 0.03, 0.013, -0.011),
    spanRing(-0.1405, 0.043, 0.028, -0.0228),
    spanRing(-0.1315, 0.048, 0.0415, -0.029),
    spanRing(-0.123, 0.048, 0.0384, -0.0332),
    spanRing(-0.1135, 0.0475, 0.0357, -0.0362),
    spanRing(-0.103, 0.0475, 0.0357, -0.0376),
    spanRing(-0.0925, 0.0475, 0.042, -0.0386),
    spanRing(-0.084, 0.047, 0.0382, -0.0383),
    spanRing(-0.0745, 0.0465, 0.0361, -0.0372),
    spanRing(-0.0635, 0.046, 0.0374, -0.0356),
    spanRing(-0.053, 0.0455, 0.0447, -0.034),
    spanRing(-0.0455, 0.045, 0.0402, -0.032),
    spanRing(-0.0365, 0.0445, 0.0377, -0.0298),
    spanRing(-0.0275, 0.044, 0.0376, -0.0273),
    spanRing(-0.0175, 0.0435, 0.0431, -0.0256),
    spanRing(-0.007, 0.043, 0.0366, -0.0312),
    spanRing(0.0005, 0.042, 0.033, -0.0412),
    spanRing(0.012, 0.04, 0.0265, -0.043),
  ], gripPivot);

  // --- the barrel: a clamp, the rings a rifle grenade slides over, the hider ---
  b.tube("barrelLug", STEEL, 0.0252, 0.0252, 0.0215, 0, BORE, 0.2655);
  b.tube("clamp", STEEL, 0.0362, 0.0362, 0.0162, 0, BORE, 0.2834);
  b.pin("clampScrew", KIT_BLACK, 0.0075, 0.004, 0, BORE + 0.0185, 0.2856, "y");
  b.tube("clampRing", STEEL, 0.0246, 0.0246, 0.0126, 0, BORE, 0.2981);
  b.tube("barrel", STEEL, 0.0162, 0.0162, 0.075, 0, BORE, 0.3405);
  for (let i = 0; i < 9; i++) b.tube("grenadeRing", STEEL, 0.0212, 0.0212, 0.0045, 0, BORE, 0.3076 + i * 0.0082);
  b.tube("barrelHex", STEEL, 0.0188, 0.0188, 0.0176, 0, BORE, 0.3829);
  b.tube("hiderCollar", STEEL, 0.0246, 0.0246, 0.0115, 0, BORE, 0.3974);
  b.tube("hiderGroove", RUBBER, 0.0225, 0.0225, 0.0018, 0, BORE, 0.404);
  b.tube("hiderCore", RUBBER, 0.0166, 0.0166, 0.034, 0, BORE, 0.4225);
  b.shell("hiderStrut", STEEL, 0.0212, 0.0036, 0.033, BORE, 0.4215, 6, Math.PI / 6, 0.6);
  b.shell("hiderCrown", STEEL, 0.0212, 0.0036, 0.0096, BORE, 0.4426, 10);

  // The carbine itself is finished. Merge it before any optic is built, so a
  // sight's parts can never end up inside the weapon's colour groups.
  const meshes: ViewSegment[] = b.merge("carbine", root);

  // The magazine: the F1's own straight steel twenty-five, its floor cut on a
  // slant. Black on every finish, so all of its detail is relief. It stands
  // square, so it leaves its well straight down (`WeaponParts.magDrop`, absent).
  // Merged into a joint of its own so the reload can pull it out
  // (`WeaponParts.magazine`).
  const magazine = b.joint(`${prefix}_magazine`, root);
  const mag = (name: string, p: readonly ProfilePoint[], w: number, bevel: number) => b.slab(name, KIT_BLACK, p, w, bevel);
  mag("magBox", [[-0.3582, -0.0337], [-0.2609, -0.0337], [-0.2609, -0.2496], [-0.3582, -0.2704]], 0.0318, 0);
  mag("magPress", [[-0.3587, -0.0341], [-0.3502, -0.0341], [-0.3502, -0.2686], [-0.3587, -0.2704]], 0.0352, 0.0012);
  mag("magPress", [[-0.3439, -0.0341], [-0.3233, -0.0341], [-0.3233, -0.2628], [-0.3439, -0.2673]], 0.0345, 0.0012);
  mag("magPress", [[-0.3166, -0.0341], [-0.2934, -0.0341], [-0.2934, -0.2565], [-0.3166, -0.2614]], 0.0345, 0.0012);
  mag("magPress", [[-0.2866, -0.0341], [-0.2786, -0.0341], [-0.2786, -0.2534], [-0.2866, -0.255]], 0.0345, 0.0012);
  mag("magPress", [[-0.2719, -0.0341], [-0.2605, -0.0341], [-0.2605, -0.2494], [-0.2719, -0.2518]], 0.0352, 0.0012);
  mag("magFloor", [[-0.3605, -0.2731], [-0.3605, -0.2664], [-0.2589, -0.2447], [-0.2589, -0.2512]], 0.0385, 0.0015);
  meshes.push(...b.merge("carbineMag", magazine));

  // Every colour group the WEAPON itself merged, taken before the optics are
  // built so a finish can never reach one — see `WeaponBuild.takeFinish`.
  const finish = b.takeFinish();

  const optics = buildOptics(b, MOUNT, prefix);
  meshes.push(...optics.meshes);

  return {
    root,
    // Both landmarks are on the BORE, which is what makes the flash and the
    // brass one claim about where the chamber is — see `BORE`.
    muzzle: new Vector3(0, BORE, 0.4474),
    // The right-hand port: brass past the ear is what a bullpup costs.
    ejectPort: new Vector3(0.042, 0.001, -0.308),
    trigger: TRIGGER,
    grip: { hand: GRIP_HAND, elbow: GRIP_ELBOW, hold: onPistolGrip(GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake, TRIGGER) },
    support: { elbow: SUPPORT_ELBOW, hold: underHandguard(-0.02, 0.14) },
    magazine,
    // A FAMAS has no hold-open: run dry, its bolt is forward on an empty
    // chamber and the only way to load one is the charging hook inside the
    // carry handle (`chHook` above) — caught from the left, yanked back the
    // length of its slot and let fly.
    reload: {
      style: "bullpup",
      action: {
        kind: "handle",
        arm: "support",
        hand: new Vector3(-0.004, 0.053, 0.027),
        pull: new Vector3(0, 0, -0.11),
      },
    },
    finish,
    sights: { kind: "fitted", assemblies: optics.sights },
    meshes,
  };
}
