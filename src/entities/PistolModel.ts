/**
 * PistolModel.ts — Builds the sidearm, a Colt M45A1 — the Marine Corps' modern
 * 1911 — measured off side-on photographs of both its sides, along with the fixed
 * notch-and-blade sight machined into its own slide.
 * Returns WeaponParts exactly as the primaries do, so `ViewModel` carries it
 * with nothing re-tuned: the only thing that makes it a sidearm is that
 * `weapons.ts` keeps it out of `PRIMARY_WEAPON_IDS`.
 * Invariants: assembled at the origin with the root at identity and merged
 * before it is moved — `weaponKit.ts` owns that contract and the primitives.
 *
 * It is the ONE weapon that does not call `optics.ts`, and that is the whole
 * point of `WeaponSights`' `fixed` shape rather than an oversight: what stands
 * on the back of the slide is a square notch rather than the rear aperture
 * every optic set here is built around. The one rule that matters is still
 * obeyed — the assembly reports a `sightCenter`, and `ViewModel.applyFit`
 * derives the aimed pose from it the same way it does for a holo — so the
 * reticle is the point of impact here for the same reason it is everywhere
 * else. Nothing about the eye reference is duplicated; only the geometry in
 * front of it is this weapon's own.
 *
 * Local +z is the barrel axis and the BORE is at y = 0, the same frame the long
 * guns are built in, so the shared helpers (`tube`, `shell`) lay rings around
 * the barrel without an offset and the viewmodel poses it with the same
 * numbers. Units are the models' throughout, 1.4 per metre.
 * Never: a height or a length authored by eye. The photograph is scaled off the
 * rail's slots and the grip's two screws, which agree, and puts the weapon at
 * Colt's published length and height (`docs/weapons.md`, "The sidearm").
 */
import type { Hold } from "./hand";
import { Vector3 } from "../math";
import { createSphere } from "../geometry/primitives";
import type { CelMaterialFactory } from "../shaders/CelShader";
import { Part } from "../world/parts";
import type { ProfilePoint } from "./facet";
import {
  onPistolGrip,
  BODY,
  KIT_BLACK,
  magDropAxis,
  POLYMER,
  spanRing,
  WeaponBuild,
  type SightAssembly,
  type WeaponParts,
} from "./weaponKit";
import type { Joint } from "./rigJoints";
import type { ViewSegment, ViewTree } from "./viewTree";

/** The bare steel: the barrel, the hammer, the screws, the magazine. A shade up from `KIT_BLACK`. */
const STEEL = "#3a3e46";
/** The floor of a cut in the slide: `BODY` in its own shadow. */
const CUT = "#1b1b21";
/** What is sunk right in: the bore, the open chamber, the slots in the screws. */
const SUNK = "#0c0d10";
/** The grip panels' G10, and the lighter of the layers it is cut through. */
const G10 = "#22211f";
const G10_LIGHT = "#35322d";

/**
 * The grip's rake — the 1911's signature ~18° off vertical, the line of its front
 * strap, and the one the magazine inside it both stands and drops along.
 */
const GRIP_RAKE = 0.3185;

/** Where the grip hangs from the frame, on its own middle line. */
const GRIP_Y = -0.04;
const GRIP_Z = -0.089;

/** The slide's crown, and the frame's rails under it. */
const SLIDE_TOP = 0.0159;
const SLIDE_FOOT = -0.0178;
/** Half the slide's width, and half the frame's behind the rail. */
const SLIDE_HALF = 0.0162;
const FRAME_HALF = 0.0144;

/**
 * The line of sight: the top of the rear posts and of the front blade, which
 * are the same height by construction. This is where `sightCenter` goes, so it
 * is the height ADS puts on the camera axis — everything behind it on this
 * weapon (the hammer, the beavertail) has to stay UNDER it, or the gun stands
 * in its own sight picture. A notch is open-topped, so unlike an aperture there
 * is no cone to clear forward of the rear sight; the slide's own top deck runs
 * along below the line and is exactly what you are meant to see.
 *
 * The real rear sight stands higher over the slide than the front one, for a
 * bullet that drops. Rounds here go straight down the axis, so both are at the
 * height between.
 */
const SIGHT_Y = 0.0245;
const REAR_SIGHT_Z = -0.1236;
const FRONT_SIGHT_Z = 0.1032;

/** The middle of the trigger's face, where the firing finger's pad lies. */
const TRIGGER = new Vector3(0, -0.0567, -0.037);
/**
 * The firing hand's palm, down the grip from where it hangs: as high as leaves the
 * web of the thumb UNDER the beavertail. The fit is not let slide it, since it
 * asks only that the web is on the back strap, and higher up the tail is in the
 * hand. Any lower and the first finger is off the trigger.
 */
const PALM_DOWN = 0.0755;
const GRIP_HOLD: Hold = {
  ...onPistolGrip(GRIP_Y, GRIP_Z, GRIP_RAKE, TRIGGER, "forward"),
  at: [0, GRIP_Y - PALM_DOWN * Math.cos(GRIP_RAKE), GRIP_Z - PALM_DOWN * Math.sin(GRIP_RAKE)],
  slide: 0,
};

/** The firing hand, which a reload turns the weapon about, and each arm's elbow, in weapon-local units. */
const GRIP_HAND = new Vector3(0.002, -0.102, -0.111);
const GRIP_ELBOW = new Vector3(0.237, -0.482, -0.488);
const SUPPORT_ELBOW = new Vector3(-0.302, -0.462, -0.328);
/**
 * The support hand has no handguard here to hold. It wraps the firing hand
 * instead: closed on that hand's own fingers, round the same axis and outside
 * them, its thumb forward along the frame. Low enough that its first finger is
 * under the trigger guard, which is what keeps the two from being one lump.
 */
const SUPPORT_HOLD: Hold = {
  at: [0, -0.139, -0.087],
  along: [0, -0.98, 0.12],
  fingers: [0.2, 0.1, 0.97],
  radius: 0.045,
  right: false,
  turn: [0, 0.5],
  round: true,
  thumb: "forward",
};

/**
 * How far the eye is held behind the notch when aimed (m) — this weapon's own,
 * since the table's "iron" figure is a rifle's. The notch, the blade and the
 * fists were all fitted against this distance.
 */
const PISTOL_EYE_RELIEF = 0.33;

/** The ejection port: cut through the right of the slide's crown, down to `foot`. */
const PORT = { z0: -0.0398, z1: 0.0003, foot: 0.0036, wall: -0.004 } as const;

/** Letters in strokes on a 1 by 1.4 cell, `[x0, y0, x1, y1]` from its foot, for the slide's marking. */
const GLYPHS: Record<"M" | "4" | "5" | "A" | "1", readonly (readonly [number, number, number, number])[]> = {
  M: [[0, 0, 0, 1.4], [0, 1.4, 0.5, 0.6], [0.5, 0.6, 1, 1.4], [1, 1.4, 1, 0]],
  "4": [[0, 1.4, 0, 0.6], [0, 0.6, 1, 0.6], [0.75, 1.4, 0.75, 0]],
  "5": [[1, 1.4, 0, 1.4], [0, 1.4, 0, 0.8], [0, 0.8, 1, 0.8], [1, 0.8, 1, 0], [1, 0, 0, 0]],
  A: [[0, 0, 0.5, 1.4], [0.5, 1.4, 1, 0], [0.2, 0.5, 0.8, 0.5]],
  "1": [[0.5, 0, 0.5, 1.4], [0.5, 1.4, 0.2, 1.1]],
};

/** A round hole or a boss, as a side profile. */
function round(z: number, y: number, r: number, sides = 12): ProfilePoint[] {
  return Array.from({ length: sides }, (_, i): ProfilePoint => {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    return [z + r * Math.cos(a), y + r * Math.sin(a)];
  });
}

/** A section seen from behind, `[x, y]`, right side first: the half given and its mirror. */
function mirrored(half: readonly ProfilePoint[]): ProfilePoint[] {
  return [...half, ...half.map(([x, y]): ProfilePoint => [-x, y]).reverse()];
}

/**
 * Builds a cel-styled Colt M45A1.
 *
 * The silhouette is the one everybody already knows, and what makes it this
 * 1911 rather than the 1911 is taken from photographs:
 *
 * - **The slide**: round-topped over flat flanks, its back raked and curved, the
 *   nose standing over the round tunnel of the recoil spring, and slanted cocking
 *   serrations at BOTH ends. The ejection port is cut through its crown.
 * - **The frame's rail**, machined out of the dust cover and not hung under it: a
 *   groove down each side and four slots across.
 * - **The trigger**: a long solid shoe with a hollow face, filling half the guard.
 * - **The frame's back end**: an upswept beavertail over the web of the hand, the
 *   bump of the grip safety below it, and the ring of the hammer just clear of the
 *   slide, kept under the sight line.
 * - **The controls**: the slide stop, an ambidextrous thumb safety with its shelf,
 *   and the round magazine catch, all where a thumb finds them.
 * - **The grip**: raked at 18°, widening to the heel, under G10 panels cut through
 *   their own layers, with two big slotted screws each.
 * - **The sights**: a long ramped rear with a square notch and a blade up front,
 *   with the three dots that make it usable at night.
 *
 * Built as the rifle is — bevelled profile slabs, sections run along the bore and
 * contoured lofts, detail at its real scale — see `docs/weapons.md`'s
 * procedural-models section.
 */
export function buildPistol(
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
): WeaponParts {
  const root = view.joint(`${prefix}_pistol`, parent);
  const b = new WeaponBuild(mats, prefix, view, root);
  b.paint("kitBlack", KIT_BLACK, false, "polymer");
  b.paint("kitSteel", STEEL);
  b.paint("kitCut", CUT, false, "none");
  b.paint("kitSunk", SUNK, false, "none");
  b.paint("kitG10", G10, false, "polymer");
  b.paint("kitG10Light", G10_LIGHT, false, "none");

  /** A section seen from behind and run along the bore: what a slab is to a side view. */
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
  const both = (name: string, color: string, profile: readonly ProfilePoint[], width: number, bevel: number, x: number) => {
    for (const side of [-1, 1]) b.slab(name, color, profile, width, bevel, side * x);
  };

  // --- the barrel: the one part of the top half that does NOT recoil ---
  // Built on the frame, under the slide, and long enough to fill it: a slide
  // locked back off the last round uncovers the front third of the barrel, and
  // a barrel that was only ever a stub behind the bushing would leave a gap of
  // open air between the slide's nose and the muzzle.
  b.shell("barrel", STEEL, 0.016, 0.0024, 0.1, 0, 0.0836, 12);
  b.tube("bore", SUNK, 0.0172, 0.0172, 0.09, 0, 0, 0.0876);
  // The hood over the chamber, which is what the port shows. It stays with the
  // barrel, so a slide held back shows an open chamber.
  run("barrelHood", STEEL, [
    [PORT.wall, PORT.foot], [0.0136, PORT.foot], [0.0131, 0.0068], [0.0106, 0.0106], [0.006, 0.0136], [0.001, 0.0147], [PORT.wall, 0.0147],
  ], PORT.z0 + 0.0022, PORT.z1 - 0.0004, 0.0004);

  // --- frame ---
  // One flat plate from the dust cover to the heel, the guard a strap under it.
  b.slab("frame", POLYMER, [
    [0.001, -0.018], [0.001, -0.0441], [-0.0072, -0.0425], [-0.0138, -0.0377], [-0.022, -0.0356], [-0.0352, -0.0359], [-0.0459, -0.04], [-0.0541, -0.0474], [-0.0586, -0.0573], [-0.0602, -0.0705], [-0.0638, -0.0781], [-0.0747, -0.0804], [-0.1307, -0.0639], [-0.1334, -0.0573], [-0.137, -0.0499], [-0.1447, -0.0432], [-0.1497, -0.0376], [-0.1488, -0.0296], [-0.1429, -0.0264], [-0.1399, -0.0227], [-0.1381, -0.018],
  ], FRAME_HALF * 2, 0.0012);
  b.slab("frameGrip", POLYMER, [
    [-0.0648, -0.0376], [-0.0602, -0.0573], [-0.0602, -0.0705], [-0.0648, -0.0787], [-0.0772, -0.1166], [-0.0902, -0.1561], [-0.0925, -0.1601], [-0.0994, -0.1636], [-0.1077, -0.1642], [-0.139, -0.1596], [-0.1595, -0.1561], [-0.164, -0.1512], [-0.1642, -0.1482], [-0.1406, -0.0889], [-0.132, -0.0705], [-0.132, -0.0376],
  ], 0.0268, 0.0045);
  // The guard's hole runs back behind the trigger, which fills that half of it.
  b.slab("guard", POLYMER, [
    [0.0004, -0.0425], [0.0004, -0.0448], [-0.0026, -0.0494], [-0.0032, -0.059], [-0.0062, -0.0669], [-0.0111, -0.0725], [-0.0179, -0.0753], [-0.027, -0.0758], [-0.0401, -0.0751], [-0.0525, -0.074], [-0.0591, -0.0751], [-0.0632, -0.0771], [-0.0632, -0.031], [-0.0072, -0.031], [0.0004, -0.0376],
  ], 0.0158, 0.001, 0, b.frame, [[
    [-0.0447, -0.0412], [-0.0237, -0.0415], [-0.0154, -0.0448], [-0.0098, -0.0514], [-0.0078, -0.059], [-0.0097, -0.0654], [-0.0151, -0.0703], [-0.022, -0.0721], [-0.0497, -0.0718], [-0.053, -0.0639], [-0.0533, -0.0557], [-0.0505, -0.0471],
  ]]);
  b.slab("trigger", KIT_BLACK, [
    [-0.0311, -0.041], [-0.0349, -0.0478], [-0.0367, -0.0565], [-0.035, -0.0654], [-0.0307, -0.0723], [-0.0385, -0.0731], [-0.051, -0.0733], [-0.0546, -0.0642], [-0.055, -0.0555], [-0.052, -0.0464], [-0.0461, -0.04],
  ], 0.0098, 0.0012);

  // The dust cover, and the rail cut out of it: full width, a groove, the rail's
  // own width again, and lands across the foot.
  const railFoot = -0.0405;
  run("railBody", POLYMER, mirrored([
    [SLIDE_HALF - 0.0006, SLIDE_FOOT], [SLIDE_HALF - 0.0006, -0.0273], [0.0112, -0.0313], [0.0148, -0.0343], [0.0148, -0.038], [0.0134, railFoot],
  ]), -0.0043, 0.071, 0.0006);
  // Behind the groove's round end the dust cover is full depth.
  b.slab("dustCover", POLYMER, [[-0.0171, -0.018], [0.0085, -0.018], [0.0085, -0.0283], [0.0019, -0.0296], [-0.0043, -0.0323], [-0.0043, -0.0382], [-0.0006, -0.04], [-0.0072, -0.0408], [-0.0171, -0.0343]], (SLIDE_HALF - 0.0006) * 2, 0.0008);
  for (const [z0, z1] of [
    [-0.0049, 0.0149],
    [0.0225, 0.0295],
    [0.0366, 0.0435],
    [0.0509, 0.0579],
    [0.0654, 0.0704],
  ] as const) run("railLand", POLYMER, mirrored([[0.0136, railFoot + 0.0006], [0.0136, railFoot], [0.0106, -0.0443]]), z0, z1, 0.0004);
  // The data matrix on the right, over it.
  b.slab("matrix", SUNK, [[-0.013, -0.0201], [-0.013, -0.0267], [-0.0064, -0.0267], [-0.0064, -0.0201]], 0.0008, 0, FRAME_HALF);

  // --- the back of the frame: the grip safety's tail and its bump ---
  b.slab("gripSafety", BODY, [
    [-0.1691, -0.0257], [-0.1679, -0.0242], [-0.1653, -0.0249], [-0.1617, -0.0272], [-0.1561, -0.0292], [-0.1478, -0.0283], [-0.1258, -0.031], [-0.1225, -0.0573], [-0.1258, -0.0787], [-0.137, -0.0889], [-0.1432, -0.0889], [-0.1465, -0.0878], [-0.1469, -0.0853], [-0.1421, -0.0741], [-0.1396, -0.0728], [-0.1365, -0.0721], [-0.1335, -0.0657], [-0.1332, -0.058], [-0.1357, -0.0509], [-0.1398, -0.046], [-0.1449, -0.0433], [-0.1505, -0.042], [-0.1571, -0.0392], [-0.163, -0.0356], [-0.1673, -0.0305],
  ], 0.0216, 0.0022);

  // --- the hammer: a ring, back at full cock and just clear of the slide ---
  // Under SIGHT_Y, since it sits between the eye and the rear notch.
  b.slab("hammer", STEEL, [
    [-0.1225, 0.0036], [-0.1348, 0.0079], [-0.138, 0.0091], [-0.1406, 0.0094], [-0.1436, 0.0086], [-0.146, 0.0068], [-0.1473, 0.0036], [-0.1474, -0.0001], [-0.1464, -0.003], [-0.1446, -0.0049], [-0.1385, -0.0071], [-0.1274, -0.0145], [-0.1225, -0.0145],
  ], 0.0112, 0.0009, 0, b.frame, [round(-0.1385, 0.001, 0.0046, 10)]);

  // --- controls, all where a right thumb finds them ---
  // The thumb safety, on both sides, down at fire: a plate, and the shelf the
  // thumb rides. The bar ahead of it on the left is the plunger's tube.
  both("safety", BODY, [
    [-0.1498, -0.031], [-0.1472, -0.0287], [-0.1307, -0.0221], [-0.1198, -0.0196], [-0.1169, -0.0217], [-0.118, -0.0313], [-0.1194, -0.04], [-0.1235, -0.0466], [-0.1304, -0.0488], [-0.1334, -0.0469], [-0.137, -0.0425], [-0.1446, -0.039], [-0.1485, -0.0351],
  ], 0.0042, 0.0009, FRAME_HALF + 0.0008);
  both("safetyShelf", BODY, [
    [-0.1338, -0.0293], [-0.1324, -0.0262], [-0.1287, -0.0244], [-0.1159, -0.0199], [-0.1096, -0.0184], [-0.1054, -0.0194], [-0.1039, -0.0217], [-0.1057, -0.0236], [-0.1142, -0.0254], [-0.1287, -0.0305], [-0.132, -0.0311],
  ], 0.0066, 0.0008, FRAME_HALF + 0.0046);
  const tubeY = -0.0236;
  b.tube("plungerTube", BODY, 0.0048, 0.0048, -0.0696 - -0.1052, -FRAME_HALF - 0.001, tubeY, (-0.0696 + -0.1052) / 2);
  // The slide stop, its thumb piece raised at the back and cut across.
  b.slab("slideStop", BODY, [
    [-0.0675, -0.0196], [-0.0648, -0.0181], [-0.0609, -0.0181], [-0.0582, -0.0204], [-0.0484, -0.0208], [-0.026, -0.0203], [-0.0214, -0.0214], [-0.0189, -0.0244], [-0.0189, -0.0283], [-0.022, -0.0316], [-0.027, -0.0326], [-0.0484, -0.0306], [-0.0675, -0.0287],
  ], 0.0042, 0.0009, -FRAME_HALF - 0.0014);
  b.slab("slideStopPad", BODY, [[-0.0675, -0.0196], [-0.0648, -0.0181], [-0.0609, -0.0181], [-0.0582, -0.0204], [-0.0484, -0.0208], [-0.0507, -0.0303], [-0.0675, -0.0287]], 0.0074, 0.0012, -FRAME_HALF - 0.002);
  for (const y of [-0.0214, -0.0226, -0.0237, -0.0249]) b.box("stopCut", SUNK, 0.0006, 0.0005, 0.0165, -FRAME_HALF - 0.0057, y, -0.0586);
  b.pin("slideStopPin", STEEL, 0.0072, 0.004, FRAME_HALF, -0.0258, -0.023);
  // The magazine catch: a round button on the left, its keyed end on the right.
  b.pin("magCatch", BODY, 0.0106, 0.006, -FRAME_HALF - 0.0008, -0.0652, -0.0663);
  b.slab("catchKey", BODY, [
    [-0.0747, -0.0632], [-0.0727, -0.0613], [-0.0665, -0.0616], [-0.0622, -0.0626], [-0.0612, -0.0652], [-0.0622, -0.0679], [-0.0665, -0.0688], [-0.0727, -0.0692], [-0.0747, -0.0672],
  ], 0.0028, 0.0006, FRAME_HALF);
  b.pin("catchScrew", STEEL, 0.005, 0.0036, FRAME_HALF, -0.0652, -0.0642);

  // --- grip: raked back off the frame ---
  // The rake is the 1911's signature and the sign is load-bearing: positive
  // `rotX` sends everything BELOW the pivot backwards. Negative would stand it
  // out over the trigger guard, which is a Luger.
  const gripPivot = b.pivot("gripPivot", 0, GRIP_Y, GRIP_Z, GRIP_RAKE);
  for (const side of [-1, 1]) {
    b.slab("gripPanel", G10, [
      [-0.1154, -0.0306], [-0.1139, -0.0275], [-0.1027, -0.0254], [-0.097, -0.0234], [-0.0912, -0.0229], [-0.0846, -0.0242], [-0.0772, -0.0277], [-0.0701, -0.0296], [-0.067, -0.0323], [-0.0747, -0.0623], [-0.0904, -0.1087], [-0.1082, -0.1645], [-0.1518, -0.1571], [-0.153, -0.1525], [-0.1566, -0.1472], [-0.139, -0.0985], [-0.1189, -0.0474],
    ], 0.0096, 0.0032, side * 0.0174);
    // Its flat: `s` from the back edge to the front, `t` from the top to the heel.
    const [topBack, topFront, footBack, footFront] = [[-0.1113, -0.0316], [-0.0711, -0.0349], [-0.1502, -0.1509], [-0.1086, -0.1584]] as const;
    const at = (s: number, t: number): ProfilePoint => [0, 1].map((k) => {
      const top = topBack[k] + (topFront[k] - topBack[k]) * s;
      return top + (footBack[k] + (footFront[k] - footBack[k]) * s - top) * t;
    }) as unknown as ProfilePoint;
    // The layers it is cut through, run down the length of it.
    for (const [s0, s1] of [[0.34, 0.64], [0.12, 0.2], [0.8, 0.88]] as const) {
      b.slab("panelLayer", G10_LIGHT, [at(s0, 0), at(s1, 0), at(s1, 1), at(s0, 1)], 0.0006, 0, side * 0.0222);
    }
    // Checkered: two sets of cuts across each other, each stopped at the heel.
    for (let i = -2; i < 13; i++) {
      for (const lean of [0, 1]) {
        const [from, to] = [i / 13, (i + 3) / 13];
        const s0 = Math.max(0, -from / (to - from));
        const s1 = Math.min(1, (1 - from) / (to - from));
        const end = (s: number, off: number) => at(lean ? 1 - s : s, from + (to - from) * s + off);
        b.slab("panelCut", SUNK, [end(s0, 0), end(s1, 0), end(s1, 0.009), end(s0, 0.009)], 0.001, 0, side * 0.0222);
      }
    }
    for (const [z, y] of [[-0.0958, -0.0413], [-0.1327, -0.1459]] as const) {
      b.pin("gripScrew", STEEL, 0.0128, 0.0022, side * 0.0221, y, z);
      b.box("screwSlot", SUNK, 0.0006, 0.0012, 0.0118, side * 0.0232, y, z).rotation.x = 0.5;
    }
  }
  b.pin("housingPin", STEEL, 0.0042, 0.0272, 0, -0.1517, -0.1548);
  b.pin("lanyardLoop", KIT_BLACK, 0.0062, 0.006, 0, -0.1575, -0.1554);

  // The frame is finished. Merged before the slide is built, so nothing on the
  // slide can land in the frame's colour groups — the slide is the one half of
  // this weapon that moves.
  const meshes: ViewSegment[] = b.merge("pistol", root);

  // --- slide ---
  // A joint of its own (`WeaponParts.slide`), at identity, so a reload that ran
  // the weapon dry can hold it back on the slide stop and drop it home. The
  // sights are machined into it and hang off it below; so do the bushing and
  // the recoil-spring plug, which ride in its nose.
  const slide = b.joint(`${prefix}_slide`, root);
  const S = SLIDE_HALF;
  const mid = -0.0089;
  // The crown and the upper flank, in three lengths: the port is cut through the
  // right of the middle one.
  const upper: readonly ProfilePoint[] = [[0.0046, SLIDE_TOP], [0.0102, 0.0146], [0.0141, 0.0112], [S, 0.0072], [S, mid]];
  run("slide", BODY, mirrored(upper), -0.1278, PORT.z0);
  run("slide", BODY, mirrored(upper), PORT.z1, 0.1307, 0.002);
  run("slidePort", BODY, [
    [PORT.wall, SLIDE_TOP], [PORT.wall, PORT.foot], [S, PORT.foot], [S, mid], ...upper.map(([x, y]): ProfilePoint => [-x, y]).reverse(),
  ], PORT.z0, PORT.z1 + 0.002);
  b.slab("chamber", SUNK, [[PORT.z0, PORT.foot], [PORT.z1, PORT.foot], [PORT.z1, 0.015], [PORT.z0, 0.015]], 0.0006, 0, PORT.wall + 0.0002);
  b.box("chamberFloor", SUNK, S - PORT.wall - 0.0006, 0.0006, PORT.z1 - PORT.z0, (S + PORT.wall) / 2, PORT.foot + 0.0002, (PORT.z0 + PORT.z1) / 2);
  // The lower flank, swept up over the spring's tunnel at the nose.
  b.slab("slideFlank", BODY, [
    [-0.1363, -0.0178], [0.0743, -0.0163], [0.0786, -0.0142], [0.0834, -0.0121], [0.09, -0.0101], [0.0966, -0.0092], [0.0999, -0.0079], [-0.1363, -0.0079],
  ].map(([z, y], i): ProfilePoint => [z, i < 2 ? SLIDE_FOOT : y]), S * 2, 0);
  b.slab("slideRear", BODY, [
    [-0.1386, -0.0179], [-0.139, -0.0157], [-0.1383, -0.0079], [-0.1367, -0.0001], [-0.1345, 0.0065], [-0.1317, 0.0114], [-0.1285, 0.0154], [-0.1208, 0.0157], [-0.1208, -0.0179],
  ], S * 2, 0.0034);
  const tunnel = { y: -0.0221, d: 0.0248 };
  b.tube("springTunnel", BODY, tunnel.d, tunnel.d, 0.1264 - 0.0669, 0, tunnel.y, (0.1264 + 0.0669) / 2);
  b.tube("springTunnel", BODY, tunnel.d - 0.004, tunnel.d, 0.1284 - 0.1264, 0, tunnel.y, (0.1284 + 0.1264) / 2);
  b.slab("tunnelWeb", BODY, [[0.0743, -0.0071], [0.1295, -0.0071], [0.1277, -0.0211], [0.0743, -0.0211]], 0.0205, 0.0008);
  // The bushing round the crown, and the plug under it.
  run("bushing", STEEL, mirrored([
    [0.0052, 0.0092], [0.0094, 0.0054], [0.0112, 0], [0.0104, -0.006], [0.0082, -0.0112], [0.0082, -0.0193], [0.005, -0.0193], [0.005, -0.0166], [0.0026, -0.0142],
  ]), 0.1303, 0.1317, 0.0005);
  b.tube("springPlug", STEEL, 0.0146, 0.0146, 0.004, 0, tunnel.y, 0.1285);
  b.tube("plugFace", SUNK, 0.0096, 0.0096, 0.0042, 0, tunnel.y, 0.1285);

  // Cocking serrations at both ends, slanted as the real ones are: broad cuts,
  // with the slide standing between them.
  const cut = (at: number, y0: number, y1: number): ProfilePoint[] => {
    const lean = 0.27;
    return [[at, y0], [at + 0.0036, y0], [at + 0.0036 - (y0 - y1) * lean, y1], [at - (y0 - y1) * lean, y1]];
  };
  for (let i = 0; i < 7; i++) both("serrRear", CUT, cut(-0.1067 + i * 0.0059, 0.0092, -0.0175), 0.0008, 0, S);
  const noseFoot = [-0.0122, -0.0105, -0.0096, -0.0091, -0.0088, -0.0087];
  for (let i = 0; i < 6; i++) both("serrFront", CUT, cut(0.0864 + i * 0.006, 0.0092, noseFoot[i]), 0.0008, 0, S);
  // On the left: the notches the safety and the slide stop come up into, and the
  // marking between the serrations.
  b.slab("safetyNotch", SUNK, [[-0.131, -0.0179], [-0.1243, -0.0123], [-0.122, -0.0123], [-0.1187, -0.0179]], 0.0008, 0, -S);
  b.slab("stopNotch", SUNK, [[0.0029, -0.018], [0.0037, -0.015], [0.0057, -0.014], [0.0085, -0.0146], [0.0114, -0.018]], 0.0008, 0, -S);
  let pen = 0.048;
  for (const c of ["M", "4", "5", "A", "1"] as const) {
    const u = 0.0052;
    const foot = -0.0087;
    for (const [x0, y0, x1, y1] of GLYPHS[c]) {
      const [za, ya, zb, yb] = [pen - x0 * u, foot + y0 * u, pen - x1 * u, foot + y1 * u];
      const t = 0.0005 / Math.hypot(zb - za, yb - ya);
      const [nz, ny] = [(yb - ya) * t, (za - zb) * t];
      b.slab("mark", SUNK, [[za + nz, ya + ny], [zb + nz, yb + ny], [zb - nz, yb - ny], [za - nz, ya - ny]], 0.0008, 0, -S);
    }
    pen -= 0.0078;
  }
  meshes.push(...b.merge("pistolSlide", slide));

  // --- the magazine, in a joint of its own so the reload can drop it ---
  // The only magazine in the kit that is INSIDE the weapon: all a seated one
  // shows is the pad under the grip. So the body is built too, sized to
  // sit wholly within the grip's walls — invisible while it is home, and the
  // whole point of the animation the moment it slides out. It leaves along the
  // grip's own rake (`magDrop`), which at 18° off vertical is the difference
  // between a magazine coming out and one passing through the front strap.
  const magazine = b.joint(`${prefix}_magazine`, root);
  b.upright("magBody", STEEL, [
    spanRing(-0.126, 0.0194, 0.033, -0.0155, 0.24),
    spanRing(0.004, 0.0194, 0.033, -0.0155, 0.24),
  ], gripPivot);
  b.slab("magPad", KIT_BLACK, [
    [-0.1449, -0.1591], [-0.1449, -0.1624], [-0.0978, -0.1698], [-0.0938, -0.1667], [-0.0904, -0.1621], [-0.0886, -0.1581], [-0.0902, -0.1561], [-0.0945, -0.1598], [-0.0994, -0.1627], [-0.1077, -0.1634], [-0.139, -0.1588],
  ], 0.0246, 0.0014);
  meshes.push(...b.merge("pistolMag", magazine));

  // Every colour group the weapon itself merged, taken before the sight is
  // built. The sidearm is offered no finishes — it is not on the kit screen —
  // so nothing ever repaints these; the list is handed back because
  // `WeaponParts` is one shape for every weapon, not several.
  const finish = b.takeFinish();

  // On the SLIDE, which is where a 1911's sights are. At rest the slide is at
  // identity, so `sightCenter`'s position is still root-local and the aimed
  // pose derives from it exactly as it did; the slide only ever moves under a
  // reload, which has already broken the aim.
  const sight = buildFixedIrons(b, prefix, slide);
  meshes.push(...sight.meshes);

  return {
    root,
    muzzle: new Vector3(0, 0, 0.138),
    // The middle of the port, which is on the right of the slide.
    ejectPort: new Vector3(0.018, 0.01, (PORT.z0 + PORT.z1) / 2),
    trigger: TRIGGER,
    grip: { hand: GRIP_HAND, elbow: GRIP_ELBOW, hold: GRIP_HOLD },
    support: { elbow: SUPPORT_ELBOW, hold: SUPPORT_HOLD },
    magazine,
    magDrop: magDropAxis(GRIP_RAKE),
    slide,
    // The last round leaves the slide on the stop; the firing thumb takes it
    // off once the fresh magazine is home. `travel` is the 1911's own stroke
    // less the little it gives back onto the stop, in model units.
    reload: { style: "pistol", action: { kind: "slide", travel: 0.058 } },
    finish,
    // Held at arm's length rather than at a cheek weld: the rifle irons' eye
    // relief would put the notch a hand's width from the face.
    sights: { kind: "fixed", sight: "iron", assembly: sight, eyeRelief: PISTOL_EYE_RELIEF },
    meshes,
  };
}

/**
 * The slide's own sights: a long ramped rear with a square notch, a blade up
 * front on its tenon, and three tritium dots.
 *
 * Both stand to exactly `SIGHT_Y`, so lining the blade up in the notch lines
 * both up with the point ADS puts on the camera axis — the picture is right by
 * construction rather than by tuning, which is the same guarantee `optics.ts`
 * gets by putting its post tip and aperture centre on one height.
 *
 * The eye reference is the NOTCH, for the reason the aperture is on the irons:
 * it is the thing you look through, and the blade lands on the axis behind it
 * for free.
 */
function buildFixedIrons(
  b: WeaponBuild,
  prefix: string,
  parent: Joint,
): SightAssembly {
  const node = b.joint(`${prefix}_sight_iron`, parent);

  // Rear: a dovetailed body ramped up from the front — snag-free, the way a carry
  // sight is — and two posts, the notch being the gap between them. The face the
  // eye reads the notch against leans back over the slide.
  const NOTCH = 0.0094;
  const WIDTH = 0.0296;
  const floor = SIGHT_Y - 0.006;
  b.slab("rearBase", KIT_BLACK, [
    [-0.1285, 0.0152], [-0.1258, floor], [-0.0994, floor], [-0.097, 0.0193], [-0.096, 0.0188], [-0.0937, 0.0121], [-0.1126, 0.0121], [-0.1095, 0.0148],
  ], WIDTH, 0.0006);
  const post = (WIDTH - NOTCH) / 2;
  for (const side of [-1, 1] as const) {
    b.slab("rearPost", KIT_BLACK, [
      [-0.1274, 0.016], [-0.1236, SIGHT_Y - 0.0006], [-0.1226, SIGHT_Y], [-0.118, SIGHT_Y], [-0.0986, 0.0198], [-0.0986, 0.016],
    ], post, 0.0007, side * ((WIDTH - post) / 2));
  }
  // Front: a blade on its own base, its tip on the same line.
  b.slab("frontBase", KIT_BLACK, [[0.1018, 0.0155], [0.1018, 0.0163], [0.1214, 0.0163], [0.1214, 0.0155]], 0.0086, 0.0004);
  b.slab("frontBlade", KIT_BLACK, [
    [0.1015, 0.0156], [0.1028, SIGHT_Y - 0.001], [0.1038, SIGHT_Y], [0.1218, SIGHT_Y], [0.1228, SIGHT_Y - 0.001], [0.1229, 0.0156],
  ], 0.006, 0.0008);
  b.merge("iron", node);

  // Three dots — two flanking the notch, one on the blade. The only thing on
  // this weapon visible against a dark treeline, and the reason the sidearm is
  // usable at night at all.
  //
  // Each stands well PROUD of the face it is set into, and that is not styling:
  // a dot sunk flush with its own post is swallowed by the post's ink and the
  // sight goes dark exactly when it is needed.
  for (const dot of [
    { x: -0.0097, z: REAR_SIGHT_Z - 0.0035 },
    { x: 0.0097, z: REAR_SIGHT_Z - 0.0035 },
    { x: 0, z: FRONT_SIGHT_Z - 0.0035 },
  ]) {
    const bead = b.lit(
      new Part(`${prefix}_sightDot`, createSphere({ diameter: 0.0044, segments: 6 })),
      node,
    );
    bead.position.set(dot.x, SIGHT_Y - 0.0042, dot.z);
  }

  const sightCenter = b.joint(`${prefix}_iron_sightCenter`, node);
  sightCenter.position.set(0, SIGHT_Y, REAR_SIGHT_Z);
  // The builder has already hung its merged colour groups and its dots from
  // `node`, so the joint itself is the list — the same bookkeeping-free rule
  // `buildOptics` follows.
  return { root: node, sightCenter, meshes: b.meshesOn(node) };
}
