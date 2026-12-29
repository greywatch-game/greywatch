/**
 * DmrModel.ts — Builds the semi-automatic marksman rifle, an HK G28 measured
 * off the maker's own side-on photographs, and hangs the same optics off its
 * rail. Returns WeaponParts, exactly as RifleModel and SmgModel do: every
 * builder is interchangeable to everything above it, which is what lets
 * `ViewModel` carry any of them.
 * Invariants: assembled at the origin with the root at identity and merged
 * before it is moved — `weaponKit.ts` owns that contract and the primitives.
 * The optics are `optics.ts`'s, built against `MOUNT` rather than re-tuned.
 * Never: a height or a length authored by eye. The photographs were scaled off
 * their own rail slots (10 mm apart), and what is wrong with a marksman rifle
 * drawn from memory is always the same thing — a magwell, a guard and a
 * magazine hung too deep under the bore (`docs/weapons.md`, "The marksman
 * rifle").
 */
import { Vector3 } from "../math";
import type { CelMaterialFactory } from "../shaders/CelShader";
import type { ProfilePoint } from "./facet";
import { buildOptics, ironSightFloor, type OpticMount } from "./optics";
import {
  onPistolGrip,
  underHandguard,
  BODY,
  METAL,
  magDropAxis,
  POLYMER,
  RUBBER,
  spanRing,
  WeaponBuild,
  type WeaponParts,
} from "./weaponKit";
import type { Joint } from "./rigJoints";
import type { ViewSegment, ViewTree } from "./viewTree";

/**
 * The magazine's rake, which is also the line it drops out along. NEGATIVE for
 * the reason the rifle's is: a box magazine leans toward the MUZZLE, and a
 * pivot's positive `rotX` sends everything below it backwards (see
 * `magDropAxis`). HK's 20-round 7.62 box is straight, so the lean is all the
 * curve it gets.
 */
const MAG_RAKE = -0.15;

/** Top face of the rail, 41 mm over the bore. */
const RAIL_TOP = 0.09;

/** The flat the rail stands on, one line from the charging handle to the muzzle end of the handguard. */
const DECK = 0.0765;

/**
 * Height of the bore above the origin: in the upper receiver, level with the
 * middle of the ejection port. The handguard floats around the barrel, so its
 * heights are written against this.
 */
const BORE_Y = 0.0328;

/** Where the upper receiver sits down on the lower. */
const SPLIT = 0.0042;

/** The receiver's front face, and the two ends of the handguard's body. */
const BREECH = 0.095;
const GUARD_REAR = 0.15;
const GUARD_FRONT = 0.654;

/** The muzzle: the hider stands almost straight out of the handguard, which is the G28's own silhouette. */
const MUZZLE_Z = 0.781;

/**
 * Where the DMR offers its rail.
 *
 * The front iron station is the one number here that is not a styling choice.
 * A marksman rifle wants the longest sight radius the receiver will give, and
 * what stops it is `optics.ts`: with a holo fitted the FOLDED front leaf still
 * stands on the rail, and the holo's view cone spreads until it runs onto it.
 * At this rail height the cone reaches the leaf's top at z = 0.53, which is
 * therefore where the station goes. The rail itself stops at 0.57 for the same
 * reason one step up — past that its teeth are inside the SCOPE's cone — so
 * the handguard's last stretch wears a low cover instead of teeth.
 */
const MOUNT: OpticMount = {
  railTop: RAIL_TOP,
  mountZ: 0.02,
  ironRearZ: -0.19,
  ironFrontZ: 0.53,
};

/**
 * How far the stock is drawn out along its tube, from closed: 30 mm, two or
 * three clicks, which is where a man in a plate carrier has it. It is what
 * bares the buffer tube between the nut and the stock.
 */
const STOCK_OUT = 0.042;

/**
 * The cheek saddle's top.
 *
 * The eye behind this weapon sits BEHIND its own butt when the irons are up, so
 * the saddle stands between the eye and the rear sight, in the one part of the
 * picture the shooter cannot look around. `ironSightFloor` at its front edge is
 * the highest it may stand (less a few millimetres of daylight). The real one,
 * wound right down, is well under that, so the photograph sets it and the floor
 * is the ceiling it is checked against.
 */
const COMB_FRONT_Z = -0.4132 - STOCK_OUT;
const COMB_TOP = Math.min(0.069, ironSightFloor(MOUNT, COMB_FRONT_Z) - 0.006);

/** The middle of the trigger's face, where the firing finger's pad lies. */
const TRIGGER = new Vector3(0, -0.059, -0.1024);
/** The grip's pivot: under the web of the hand, a finger's breadth over the trigger. */
const GRIP_AT = { y: -0.05, z: -0.1644, rake: 0.32 } as const;
/**
 * The firing hand, which a reload turns the weapon about, and each arm's
 * elbow, in weapon-local units. The support hand has the grip panels in it,
 * short of the bipod folded under the far end.
 */
const GRIP_HAND = new Vector3(0.02, -0.108, -0.172);
const GRIP_ELBOW = new Vector3(0.26, -0.508, -0.547);
const SUPPORT_ELBOW = new Vector3(-0.3, -0.5 + BORE_Y, 0.1);

/** The magazine's and the bipod's own black. Not a finish group, so they are black on a gun of any colour. */
const KIT_BLACK = "#181a1e";

/** One half of a section seen from the muzzle, top to bottom, `[x, y]`; the other is its mirror. */
type HalfSection = readonly (readonly [number, number])[];

/**
 * The upper receiver: a narrow deck under the rail, a shoulder, and the round
 * of the bolt carrier standing out below it.
 */
const UPPER: HalfSection = [
  [0.0185, DECK],
  [0.0215, 0.0735],
  [0.0215, 0.0555],
  [0.031, 0.046],
  [0.031, 0.0135],
  [0.0265, SPLIT],
];

/**
 * The handguard: an octagon cut away at its four diagonals, so each of its four
 * rails stands on a rib of its own. Drawn flat-sided it is a plank with slots
 * in it; every one of these shelves is a line down the whole weapon.
 */
const GUARD: HalfSection = [
  [0.0185, DECK],
  [0.021, 0.074],
  [0.021, 0.07],
  [0.0345, 0.0545],
  [0.0345, 0.051],
  [0.0315, 0.0485],
  [0.0315, 0.0405],
  [0.038, 0.0375],
  [0.038, 0.0175],
  [0.032, 0.014],
  [0.032, 0.0075],
  [0.0225, 0.004],
  [0.0225, -0.0055],
  [0.02, -0.0075],
];

/** The barrel nut and the gas block, bare where the handguard is cut back from the receiver. */
const NUT: HalfSection = [
  [0.0185, DECK - 0.001],
  [0.0195, 0.069],
  [0.028, 0.057],
  [0.028, 0.012],
  [0.0195, 0.001],
  [0.0195, -0.006],
];

/** The stock's own tube, a rounded box over the buffer tube. */
const STOCK: HalfSection = [
  [0.013, 0.0616],
  [0.0215, 0.0565],
  [0.0255, 0.047],
  [0.0255, 0.01],
  [0.0205, -0.0008],
  [0.0135, -0.0054],
];

/** The crown of the cheek saddle, over the stock. */
const SADDLE: HalfSection = [
  [0.0155, COMB_TOP],
  [0.0265, COMB_TOP - 0.0055],
  [0.0325, COMB_TOP - 0.0165],
  [0.0325, 0.012],
  [0.028, 0.01],
];

/** Digits and a letter in strokes on a 1 by 2 cell, `[x, y, w, h]` from its foot, for the magwell's marking. */
const GLYPHS: Record<"G" | "2" | "8", readonly (readonly [number, number, number, number])[]> = {
  G: [[0, 0, 0.2, 2], [0, 1.8, 1, 0.2], [0, 0, 1, 0.2], [0.8, 0, 0.2, 1], [0.5, 0.85, 0.5, 0.2]],
  "2": [[0, 1.8, 1, 0.2], [0.8, 0.9, 0.2, 1.1], [0, 0.9, 1, 0.2], [0, 0, 0.2, 1.1], [0, 0, 1, 0.2]],
  "8": [[0, 0, 0.2, 2], [0.8, 0, 0.2, 2], [0, 1.8, 1, 0.2], [0, 0.9, 1, 0.2], [0, 0, 1, 0.2]],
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
 * Builds a cel-styled HK G28. Local +z is the barrel axis, origin at the
 * receiver centre — the same frame the other weapons are built in, so the
 * viewmodel poses any of them with the same numbers — with the bore `BORE_Y`
 * above it.
 *
 * An HK417 at heart, and what makes it the marksman's version rather than a big
 * rifle is five things, each of them measured:
 *
 * - **The long handguard with almost no barrel in front of it**: an octagon
 *   with textured panels clipped to its flanks, and a hider standing straight
 *   out of its nose.
 * - **A SHALLOW lower.** The well is 55 mm under the split and the guard is a
 *   round loop, not a box.
 * - **The magazine**, wide front to back and leaning to the muzzle, in plain
 *   black polymer.
 * - **The cheek saddle**, a plate folded over the stock and slotted for the two
 *   bolts it winds up and down on.
 * - **The buffer tube and its fat nut**, bare between the receiver and a stock
 *   that slides.
 *
 * Built as the rifle is — bevelled profile slabs and contoured lofts, detail at
 * its real scale, controls small and dark, machining as dark inlays — see
 * `docs/weapons.md`'s procedural-models section.
 */
export function buildDmr(
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
): WeaponParts {
  const root = view.joint(`${prefix}_dmr`, parent);
  const b = new WeaponBuild(mats, prefix, view, root);
  b.paint("kitBlack", KIT_BLACK, false, "polymer");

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

  // --- upper receiver ---
  run("upper", BODY, UPPER, -0.194, BREECH, 0.002);
  // Its back end leans down and forward into the lower.
  b.slab("upperRear", BODY, [
    [-0.19, SPLIT],
    [-0.194, SPLIT],
    [-0.2175, 0.0555],
    [-0.19, 0.0555],
  ], 0.056, 0.002);
  b.slab("upperDeck", BODY, [
    [-0.19, 0.053],
    [-0.217, 0.053],
    [-0.2255, 0.06],
    [-0.2255, 0.0735],
    [-0.2225, DECK],
    [-0.19, DECK],
  ], 0.0428, 0.002);
  // The rail, at a real rail's pitch and very nearly its width: the clamps of
  // the optics are what stop it going narrower.
  b.picatinny("rail", 0, DECK, -0.212, 56, { width: 0.034, height: RAIL_TOP - DECK, pitch: 0.014 });
  // The boss over the gas tube, on the left shoulder.
  b.slab("boss", BODY, [
    [0.0555, 0.0655],
    [0.0229, 0.0655],
    [0.0229, 0.056],
    [0.034, 0.0435],
    [0.0445, 0.0435],
    [0.0555, 0.056],
  ], 0.015, 0.002, -0.0255);
  // The raised fence round the bolt catch, and the catch in it.
  b.slab("catchFence", BODY, [
    [-0.031, 0.0075],
    [-0.031, 0.024],
    [-0.0375, 0.0335],
    [-0.0455, 0.036],
    [-0.0724, 0.036],
    [-0.0724, 0.0295],
    [-0.0475, 0.029],
    [-0.0415, 0.0265],
    [-0.0385, 0.0215],
    [-0.0385, 0.0075],
  ], 0.006, 0.0012, -0.031);
  b.slab("boltCatch", POLYMER, pad(-0.0636, -0.0436, 0.0037, 0.0213, 0.003), 0.007, 0.001, -0.0325);
  for (let i = 0; i < 4; i++) b.box("catchRib", RUBBER, 0.0008, 0.0014, 0.0165, -0.0362, 0.0068 + i * 0.0038, -0.0536);
  b.slab("catchStem", POLYMER, pad(-0.0586, -0.0522, -0.0215, 0.006, 0.0015), 0.005, 0.0008, -0.029);

  // The right flank: the port with the bolt lying in it, its cover hung open
  // under it, and the deflector the brass comes off.
  b.slab("ejectPort", RUBBER, pad(-0.045, 0.06, 0.0185, 0.0442, 0.003), 0.002, 0, 0.0305);
  b.slab("boltInPort", METAL, pad(-0.022, 0.034, 0.0285, 0.036, 0.002), 0.002, 0, 0.0309);
  b.slab("portCover", BODY, [
    [-0.043, 0.0165],
    [0.058, 0.0165],
    [0.058, 0.0085],
    [0.054, 0.0055],
    [-0.039, 0.0055],
    [-0.043, 0.0085],
  ], 0.004, 0.001, 0.032);
  b.slab("deflector", BODY, [
    [-0.076, 0.019],
    [-0.048, 0.019],
    [-0.048, 0.029],
    [-0.062, 0.0455],
    [-0.076, 0.0455],
  ], 0.012, 0.0025, 0.0335);

  // The charging handle: a T seen from above, its latch on the left wing.
  const over = b.pivot("chPlan", 0, 0.0665, 0, 0);
  over.rotation.z = Math.PI / 2;
  b.slab("chHandle", POLYMER, [
    [-0.224, -0.013],
    [-0.231, -0.0145],
    [-0.2335, -0.029],
    [-0.237, -0.033],
    [-0.243, -0.033],
    [-0.2465, -0.0275],
    [-0.2465, 0.0275],
    [-0.243, 0.033],
    [-0.237, 0.033],
    [-0.2335, 0.029],
    [-0.231, 0.0145],
    [-0.224, 0.013],
  ], 0.0095, 0.002, 0, over);
  b.slab("chLatch", RUBBER, [
    [-0.2, 0.0595],
    [-0.2, 0.0655],
    [-0.206, 0.0705],
    [-0.236, 0.0715],
    [-0.236, 0.0615],
    [-0.214, 0.0585],
  ], 0.007, 0.0015, -0.0285);

  // --- handguard ---
  run("handguard", BODY, GUARD, GUARD_REAR, GUARD_FRONT, 0.0015);
  // Cut back from the receiver, so the barrel nut shows and only the top and
  // bottom ribs run through; the clamp that holds it on is a loop round it.
  run("barrelNut", RUBBER, NUT, BREECH - 0.002, GUARD_REAR + 0.002, 0);
  b.slab("topRib", BODY, [
    [BREECH + 0.001, 0.0685],
    [GUARD_REAR + 0.004, 0.0685],
    [GUARD_REAR + 0.004, DECK],
    [BREECH + 0.001, DECK],
  ], 0.042, 0.002);
  b.slab("bottomRib", BODY, [
    [BREECH + 0.001, -0.0075],
    [GUARD_REAR + 0.004, -0.0075],
    [GUARD_REAR + 0.004, 0.0035],
    [BREECH + 0.001, 0.0035],
  ], 0.045, 0.002);
  b.slab("clampLoop", BODY, pad(0.129, 0.143, 0, 0.0535, 0.004), 0.069, 0.002);
  b.slab("clampBlock", POLYMER, pad(0.1, 0.1255, 0.012, 0.041, 0.005), 0.064, 0.002);
  // The panels clipped over the side rails, five textured squares and a thumb
  // rest. A panel is furniture, so a finish tells it from the aluminium.
  both("panel", POLYMER, [
    [0.4525, 0.009],
    [0.4525, 0.0445],
    [0.4465, 0.0505],
    [0.161, 0.0505],
    [0.153, 0.046],
    [0.153, 0.007],
    [0.158, 0.0025],
    [0.4465, 0.0025],
  ], 0.013, 0.0035, 0.0395);
  for (let i = 0; i < 5; i++) {
    const z = 0.3784 - i * 0.0404;
    both("panelGrip", RUBBER, pad(z - 0.0161, z + 0.0161, 0.0065, 0.0462, 0.003), 0.002, 0, 0.0454);
  }
  both("panelThumb", RUBBER, pad(0.166, 0.194, 0.0145, 0.036, 0.004), 0.002, 0, 0.0454);
  for (const y of [0.0145, 0.036]) {
    both("panelSlit", RUBBER, pad(0.408, 0.4515, y - 0.0009, y + 0.0009, 0.0003), 0.002, 0, 0.0453);
  }
  // Lightening slots along the lower diagonal, ahead of the panels.
  for (const z of [0.586, 0.518]) {
    b.slab("guardSlot", RUBBER, pad(z - 0.0225, z + 0.0225, 0.0082, 0.0135, 0.0025), 0.0652, 0);
  }
  // Past the last tooth the rail wears a cover, held under the scope's cone.
  b.slab("railCover", POLYMER, [
    [0.569, DECK - 0.002],
    [0.569, 0.0805],
    [0.573, 0.0832],
    [0.6465, 0.0832],
    [0.6505, 0.0795],
    [0.6505, DECK - 0.002],
  ], 0.037, 0.002);
  for (const z of [0.5895, 0.6215]) b.box("railCoverGrip", RUBBER, 0.026, 0.001, 0.0235, 0, 0.0833, z);
  b.picatinny("bottomRail", 0, -0.007, 0.106, 22, { width: 0.034, height: 0.0062, pitch: 0.014, facing: "down" });

  // --- bipod, folded forward along the underside ---
  // Deployed legs would be geometry the player can never use — nothing here
  // rests a weapon on anything — so it is stowed, which is also the only state
  // it would be in while the weapon is being carried. All of it is black but the
  // clamp, which is the handguard's.
  b.slab("bipodClamp", BODY, pad(0.432, 0.49, -0.0205, -0.0065, 0.003), 0.04, 0.002);
  b.slab("bipodYoke", KIT_BLACK, [
    [0.486, -0.0185],
    [0.438, -0.0185],
    [0.43, -0.027],
    [0.4355, -0.0445],
    [0.448, -0.0505],
    [0.47, -0.0475],
    [0.486, -0.038],
  ], 0.05, 0.003);
  b.pin("bipodPivot", KIT_BLACK, 0.01, 0.054, 0, -0.034, 0.4535);
  for (const side of [-1, 1] as const) {
    b.tube("bipodLeg", KIT_BLACK, 0.0155, 0.0155, 0.142, side * 0.0165, -0.0335, 0.549);
    b.tube("bipodCollar", KIT_BLACK, 0.0185, 0.0185, 0.012, side * 0.0165, -0.0335, 0.612);
    b.tube("bipodInner", KIT_BLACK, 0.0105, 0.0105, 0.042, side * 0.0165, -0.0335, 0.638);
    b.tube("bipodFoot", KIT_BLACK, 0.0215, 0.017, 0.026, side * 0.0165, -0.0335, 0.668);
    b.tube("bipodSpring", KIT_BLACK, 0.0075, 0.0075, 0.094, side * 0.022, -0.0195, 0.533);
  }

  // --- barrel: hardly any of it, and HK's long-slotted hider ---
  const f = BORE_Y;
  b.tube("barrelHole", RUBBER, 0.043, 0.043, 0.003, 0, f, GUARD_FRONT);
  b.tube("barrel", BODY, 0.028, 0.03, 0.06, 0, f, 0.66);
  b.tube("mzFlange", BODY, 0.0335, 0.0335, 0.007, 0, f, 0.6855);
  b.tube("mzNeck", BODY, 0.0285, 0.0265, 0.02, 0, f, 0.698);
  b.tube("mzCore", RUBBER, 0.0165, 0.0165, 0.07, 0, f, 0.738);
  b.shell("mzProng", BODY, 0.017, 0.0055, 0.066, f, 0.739, 6, Math.PI / 6, 0.52);
  b.shell("mzCrown", BODY, 0.0165, 0.0058, 0.0115, f, MUZZLE_Z - 0.00575, 10);

  // --- lower receiver ---
  // The well: 55 mm deep at the front and 63 at the back, its floor running
  // down to the rear with the magazine's lean.
  b.slab("magwell", POLYMER, [
    [0.09, SPLIT],
    [0.0944, 0.0005],
    [0.094, -0.0125],
    [0.086, -0.0165],
    [0.0795, -0.0205],
    [0.0773, -0.027],
    [0.0773, -0.071],
    [-0.0573, -0.084],
    [-0.0565, -0.07],
    [-0.053, -0.057],
    [-0.0555, -0.047],
    [-0.062, -0.0414],
    [-0.062, SPLIT],
  ], 0.056, 0.003);
  b.slab("magwellLip", POLYMER, [
    [0.0828, -0.0575],
    [0.0836, -0.0695],
    [0.0815, -0.0722],
    [-0.0565, -0.0861],
    [-0.0588, -0.0835],
    [-0.0585, -0.0722],
  ], 0.065, 0.0028);
  b.slab("lower", POLYMER, [
    [-0.055, SPLIT],
    [-0.1945, SPLIT],
    [-0.2182, 0.0566],
    [-0.2205, 0.0607],
    [-0.2385, 0.0607],
    [-0.2385, -0.0178],
    [-0.2035, -0.0178],
    [-0.1915, -0.0205],
    [-0.1825, -0.031],
    [-0.1752, -0.0414],
    [-0.055, -0.0414],
  ], 0.047, 0.0025);
  // The rib under the split, and the pocket the magazine catch lies in.
  b.slab("lowerRib", POLYMER, pad(-0.06, 0.0785, -0.0062, 0.0005, 0.0015), 0.0586, 0.0012);
  b.slab("catchPocket", RUBBER, pad(-0.0585, -0.0014, -0.0409, -0.0271, 0.0045), 0.0566, 0);
  both("magCatch", POLYMER, pad(-0.0535, -0.0052, -0.0381, -0.0299, 0.003), 0.004, 0.001, 0.028);
  // Pins at the size pins are, and black: bright ones scatter over the flank
  // as white dots.
  b.pin("pivotPin", RUBBER, 0.0105, 0.0575, 0, -0.0063, 0.086);
  b.pin("takedownPin", RUBBER, 0.009, 0.0485, 0, -0.0033, -0.1652);
  b.pin("firePin", RUBBER, 0.0055, 0.048, 0, -0.0163, -0.0744);
  b.pin("firePin", RUBBER, 0.0055, 0.048, 0, -0.0271, -0.1043);
  // The selector: a disc with a lever trailing back from it, on both flanks.
  b.pin("selDisc", RUBBER, 0.0148, 0.0505, 0, -0.0209, -0.1439);
  both("selLever", RUBBER, [
    [-0.148, -0.0183],
    [-0.169, -0.0178],
    [-0.1707, -0.0196],
    [-0.169, -0.0214],
    [-0.148, -0.0235],
  ], 0.004, 0.0008, 0.0252);
  b.pin("selScrew", BODY, 0.006, 0.0545, 0, -0.0209, -0.1439);
  // What is cut into the left flank: the model, the calibre under it, and the
  // two positions beside the selector.
  let pen = 0.0575;
  for (const c of ["G", "2", "8"] as const) {
    for (const [x, y, w, h] of GLYPHS[c]) {
      const u = 0.0052;
      b.box("mark", METAL, 0.001, h * u, w * u, -0.0281, -0.05 + (y + h / 2) * u, pen - (x + w / 2) * u);
    }
    pen -= 0.0076;
  }
  for (const [z, len] of [[0.0575, 0.007], [0.0485, 0.0095], [0.037, 0.006], [0.029, 0.0055]] as const) {
    b.box("mark", METAL, 0.001, 0.0024, len, -0.0281, -0.0551, z - len / 2);
  }
  for (const [y, z] of [[-0.0058, -0.1437], [-0.0238, -0.1236]] as const) {
    b.box("mark", METAL, 0.001, 0.0045, 0.0095, -0.0236, y, z);
  }

  // The guard is a round loop hung between the well and a post on the lower.
  b.slab("guardPost", POLYMER, [
    [-0.121, -0.0405],
    [-0.1325, -0.0405],
    [-0.1325, -0.0848],
    [-0.117, -0.0848],
    [-0.1165, -0.077],
    [-0.1225, -0.07],
  ], 0.036, 0.002);
  b.slab("guardCorner", POLYMER, [[-0.119, -0.0405], [-0.106, -0.0405], [-0.1235, -0.054]], 0.03, 0.001);
  b.slab("guardCorner", POLYMER, [[-0.056, -0.0405], [-0.073, -0.0405], [-0.053, -0.0545]], 0.03, 0.001);
  b.slab("guard", POLYMER, [
    [-0.0525, -0.0745],
    [-0.0605, -0.084],
    [-0.0735, -0.0912],
    [-0.0905, -0.0942],
    [-0.1065, -0.0925],
    [-0.1195, -0.0858],
    [-0.1165, -0.0815],
    [-0.105, -0.088],
    [-0.0905, -0.0896],
    [-0.0755, -0.0868],
    [-0.064, -0.08],
    [-0.0575, -0.071],
  ], 0.02, 0.0015);
  b.pin("guardPin", RUBBER, 0.0045, 0.0375, 0, -0.0795, -0.1245);
  // A blade hollow along its face where the finger lies, hooked at the tip.
  b.slab("trigger", METAL, [
    [-0.0965, -0.04],
    [-0.1005, -0.0472],
    [-0.1022, -0.0572],
    [-0.0995, -0.0672],
    [-0.0937, -0.074],
    [-0.0945, -0.0757],
    [-0.0992, -0.0742],
    [-0.1045, -0.0672],
    [-0.1073, -0.0572],
    [-0.1075, -0.0472],
    [-0.1085, -0.04],
  ], 0.0085, 0.001);

  // --- grip: HK's, straight down the front with no finger grooves, waisted
  // under the web of the hand and swelling to the heel ---
  const gripPivot = b.pivot("gripPivot", 0, GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake);
  b.upright("grip", POLYMER, [
    spanRing(-0.1385, 0.049, 0.0395, -0.031),
    spanRing(-0.124, 0.049, 0.042, -0.0319),
    spanRing(-0.1165, 0.0475, 0.0392, -0.0319),
    spanRing(-0.098, 0.047, 0.0383, -0.0319),
    spanRing(-0.0715, 0.047, 0.0387, -0.0303),
    spanRing(-0.0483, 0.0455, 0.0384, -0.0271),
    spanRing(-0.0314, 0.0435, 0.0376, -0.0239),
    spanRing(-0.0105, 0.0415, 0.0362, -0.0245),
    spanRing(0.0077, 0.04, 0.032, -0.0337),
    spanRing(0.0154, 0.037, 0.0298, -0.0455),
    spanRing(0.0195, 0.035, 0.028, -0.0475),
  ], gripPivot);
  b.upright("gripFloor", RUBBER, [
    spanRing(-0.1465, 0.043, 0.0375, -0.028),
    spanRing(-0.138, 0.0465, 0.0385, -0.0298),
  ], gripPivot);
  // The stippled panel on each flank.
  b.slab("gripPanel", RUBBER, [
    [0.01, -0.0205],
    [0.0205, -0.03],
    [0.0215, -0.105],
    [0.016, -0.1115],
    [-0.0095, -0.1115],
    [-0.0135, -0.105],
    [-0.0125, -0.066],
    [-0.0035, -0.032],
  ], 0.0484, 0.0008, 0, gripPivot);

  // --- the buffer tube, its nut, and the stock that slides on it ---
  b.slab("endPlate", BODY, pad(-0.2428, -0.238, -0.0186, 0.0612, 0.0015), 0.0505, 0.001);
  b.tube("tubeNut", BODY, 0.0545, 0.0545, 0.0345, 0, BORE_Y, -0.26);
  b.tube("tubeNutLip", RUBBER, 0.0555, 0.0555, 0.0035, 0, BORE_Y, -0.2755);
  b.pin("tubeNutHole", RUBBER, 0.007, 0.0535, 0, 0.0405, -0.2525);
  b.tube("bufferTube", BODY, 0.0465, 0.0465, 0.09, 0, BORE_Y, -0.315);
  b.tube("tubeRing", RUBBER, 0.0475, 0.0475, 0.0025, 0, BORE_Y, -0.2985);

  const S = -STOCK_OUT;
  /** A side profile on the stock, slid out along the tube with it. */
  const out = (p: readonly ProfilePoint[]): ProfilePoint[] => p.map(([z, y]) => [z + S, y]);
  run("stockTube", POLYMER, STOCK, -0.543 + S, -0.2801 + S, 0.003);
  // The web under it, thinner than the tube, in a rim as wide as it is: a
  // moulding with its panel sunk.
  b.slab("stockWeb", POLYMER, out([
    [-0.3197, 0.01],
    [-0.3197, -0.0054],
    [-0.332, -0.0105],
    [-0.3403, -0.0217],
    [-0.3418, -0.038],
    [-0.4045, -0.039],
    [-0.4925, -0.1174],
    [-0.5136, -0.1174],
    [-0.524, -0.0347],
    [-0.528, 0.01],
  ]), 0.034, 0.002);
  b.slab("stockRim", POLYMER, out([
    [-0.3418, -0.038],
    [-0.4045, -0.039],
    [-0.4925, -0.1174],
    [-0.5136, -0.1174],
    [-0.5145, -0.1085],
    [-0.4958, -0.1085],
    [-0.408, -0.0302],
    [-0.3418, -0.0292],
  ]), 0.044, 0.002);
  for (let i = 0; i < 9; i++) {
    const y = -0.043 - i * 0.0068;
    const z = -0.4315 - i * 0.0076;
    b.slab("stockRib", RUBBER, out([
      [z + 0.0125, y + 0.0022],
      [z - 0.0125, y - 0.0008],
      [z - 0.0125, y - 0.0036],
      [z + 0.0125, y - 0.0008],
    ]), 0.0352, 0);
  }
  both("stockSlot", RUBBER, out(pad(-0.4115, -0.3465, 0.0125, 0.0172, 0.002)), 0.002, 0, 0.0251);
  b.slab("stockCatch", RUBBER, out(pad(-0.3745, -0.3575, -0.0415, -0.036, 0.0015)), 0.02, 0.0008);

  // The cheek saddle: a crown over the stock and a cheek down each side of it,
  // slotted for the two bolts it is wound up and down on.
  run("saddle", POLYMER, SADDLE, -0.5408 + S, -0.4132 + S, 0.003);
  both("saddleCheek", POLYMER, out([
    [-0.4132, 0.03],
    [-0.4132, -0.0265],
    [-0.4165, -0.0345],
    [-0.424, -0.0386],
    [-0.529, -0.0386],
    [-0.5355, -0.0345],
    [-0.5385, -0.0265],
    [-0.5408, 0.03],
  ]), 0.005, 0.0012, 0.03);
  for (const z of [-0.4354, -0.5091]) {
    b.slab("saddleSlot", RUBBER, out(pad(z - 0.0058, z + 0.0058, -0.0289, 0.0093, 0.004)), 0.0658, 0);
    b.pin("saddleBolt", BODY, 0.0085, 0.0675, 0, 0.0032, z + S);
  }

  // The pad: canted, deeper at the heel than at the toe, and toothed.
  const teeth: ProfilePoint[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const y = -0.1115 + t * 0.1655;
    const z = -0.5495 - t * 0.0195;
    teeth.push([z + 0.0026, y - 0.0035], [z, y]);
  }
  b.slab("buttPad", RUBBER, out([
    [-0.5405, 0.0609],
    [-0.5235, -0.0347],
    [-0.513, -0.1158],
    [-0.546, -0.1158],
    ...teeth,
    [-0.5665, 0.0609],
  ]), 0.052, 0.0012);

  // Merged before any optic is built, so a sight's parts can never end up
  // inside the weapon's colour groups.
  const meshes: ViewSegment[] = b.merge("dmr", root);

  // --- magazine: HK's straight twenty-round box ---
  // Wide front to back and thin across. One black, so all of its detail is
  // relief: a frame, a spine down each flank and the ribs a glove pulls it by.
  // Merged into a joint of its own so the reload can drop it (see
  // `WeaponParts.magazine`).
  const magazine = b.joint(`${prefix}_magazine`, root);
  const magPivot = b.pivot("magPivot", 0, -0.08, 0.0165, MAG_RAKE);
  const slab = (name: string, p: readonly ProfilePoint[], w: number, bevel: number) =>
    b.slab(name, KIT_BLACK, p, w, bevel, 0, magPivot);
  slab("magBox", pad(-0.0535, 0.0535, -0.104, 0.052, 0.002), 0.0365, 0);
  for (const [z0, z1] of [[0.0465, 0.0567], [0.0065, 0.0155], [-0.0567, -0.0465]] as const) {
    slab("magSpine", pad(z0, z1, -0.105, 0.056, 0.002), 0.0415, 0.0015);
  }
  slab("magBand", pad(-0.0567, 0.0567, 0.045, 0.056, 0.002), 0.041, 0.0012);
  for (let i = 0; i < 6; i++) {
    const y = -0.0935 + i * 0.0132;
    slab("magRib", pad(-0.05, 0.05, y - 0.0034, y + 0.0034, 0.001), 0.0396, 0.0012);
  }
  slab("magFloor", [
    [0.0585, -0.104],
    [0.0625, -0.107],
    [0.0625, -0.118],
    [0.059, -0.121],
    [-0.0585, -0.121],
    [-0.062, -0.118],
    [-0.062, -0.107],
    [-0.0585, -0.104],
  ], 0.047, 0.003);
  meshes.push(...b.merge("dmrMag", magazine));

  // Every colour group the WEAPON itself merged, taken before the optics are
  // built so a finish can never reach one — see `WeaponBuild.takeFinish`.
  const finish = b.takeFinish();

  const optics = buildOptics(b, MOUNT, prefix);
  meshes.push(...optics.meshes);

  return {
    root,
    muzzle: new Vector3(0, BORE_Y, MUZZLE_Z),
    // The port on the right of the receiver.
    ejectPort: new Vector3(0.036, 0.034, 0.005),
    trigger: TRIGGER,
    grip: {
      hand: GRIP_HAND,
      elbow: GRIP_ELBOW,
      hold: onPistolGrip(GRIP_AT.y, GRIP_AT.z, GRIP_AT.rake, TRIGGER),
    },
    support: { elbow: SUPPORT_ELBOW, hold: underHandguard(0.0265, 0.325, 0.05) },
    magazine,
    magDrop: magDropAxis(MAG_RAKE),
    // An AR-pattern lower: dry, the carrier is held on the catch over the
    // magazine release (`boltCatch` above), and the heel of the support hand
    // drops it.
    reload: {
      style: "rifle",
      action: {
        kind: "catch",
        // The lower half of the paddle: struck at its middle, the fingertips
        // reach the body of a big scope.
        hand: new Vector3(-0.036, 0, -0.0536),
        strike: new Vector3(0.036, 0.006, 0),
      },
    },
    finish,
    sights: { kind: "fitted", assemblies: optics.sights },
    meshes,
  };
}
