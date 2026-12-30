/**
 * optics.ts — Every fittable sight, built onto whatever weapon asked for it.
 * Owns: the geometry of the irons, the three dots, the prism and the two scopes,
 * and the eye reference each one reports. Owns nothing about what a sight DOES
 * — that is `sights.ts`, from `CONFIG.sights`.
 *
 * Shared by every weapon with a rail on purpose: an optic is a thing bolted to
 * one, and every primary has one. Duplicating these builders per weapon would
 * be a place per weapon for the eye reference to drift, and the eye reference
 * is the number ADS derives the whole aimed pose from.
 *
 * Everything here is expressed against the weapon's own `OpticMount` — the
 * height of its rail and where along it the sight sits — so the same optic
 * lands correctly on a receiver of a different height without a single number
 * being re-tuned. That is not a convenience: `ViewModel.setSight` derives the
 * aimed pose from `sightCenter`, so a sight that ends up somewhere else is
 * still perfectly aligned, just carried differently.
 *
 * The other number everything is measured against is `eyeDistance` — how far
 * back the eye is held, which is what turns a length here into the angle the
 * shooter actually gets. It lives in `CONFIG.sights`, so an optic's size and
 * its eye relief are two halves of one decision; see `eyeDistance` below.
 *
 * Invariants: each optic is merged into its OWN meshes rather than into the
 * weapon's, which is what lets one be swapped for another without rebuilding
 * the gun under it. Emissive parts go through `build.lit`, never `collect`.
 * Everything is built as `Part`s on `src/geometry/` buffers, as the weapon
 * is (`weaponKit.ts`): a housing becomes SEGMENTS our renderer draws at
 * `build.merge`, a bead or a reticle at `build.lit` (a reticle's bars merged by
 * `mergeParts` and made one by `segmentOf` first), and the glass that is seen
 * THROUGH, the one surface drawn with a look of its own, a BLENDED segment of
 * role `"glass"` drawn after the opaque parts, its colour and alpha plain data on
 * it (`ViewSegment.glass`). Each hangs from its sight's JOINT
 * (`WeaponBuild.hang`), which is the switch a loadout change throws.
 *
 * **What a PICTURE depends on is solved up here and what a housing looks like is
 * drawn in the builders, and the second may not move the first**: every housing is
 * a wall OUTSIDE its sight's cone, and nothing on one may stand out past the
 * eyepiece as the eye sees it. The fittings they share (the clamp, the bolts, the
 * caps, the folded irons, the lens) are `opticKit.ts`'s.
 */
import { Vector3 } from "../math";
import { CONFIG } from "../config";
import type { GeometryBuffer } from "../geometry/buffer";
import {
  createBox,
  createDisc,
  createPlane,
  createSphere,
  createTorus,
  DOUBLESIDE,
} from "../geometry/primitives";
import { mergeParts, Part } from "../world/parts";
import type { ProfilePoint, TurnedPoint } from "./facet";
import { HEX_SIDES, type HalfSection, OpticKit, reach } from "./opticKit";
import type { Joint } from "./rigJoints";
import { segmentOf, toSegment, type ViewGlass, type ViewSegment } from "./viewTree";
import { SIGHT_IDS, type SightId } from "./sights";
import { METAL, RUBBER, type SightAssembly, type WeaponBuild } from "./weaponKit";

/**
 * A glass's look: `hex` as `Color3.FromHexString` read it (each channel the
 * byte over 255, the same doubles) and its alpha — what the glass's own
 * unlit `StandardMaterial` held until the owner's decision of 2026-11-01.
 */
function glassLook(hex: string, alpha: number): ViewGlass {
  return {
    emissive: {
      r: parseInt(hex.substring(1, 3), 16) / 255,
      g: parseInt(hex.substring(3, 5), 16) / 255,
      b: parseInt(hex.substring(5, 7), 16) / 255,
    },
    alpha,
  };
}

/**
 * Where a weapon offers its rail, and where along it a sight sits. Everything
 * an optic builds is measured from these four numbers, and from the fifth when
 * a weapon states it.
 */
export interface OpticMount {
  /** Top face of the receiver's rail — what every sight base stands on. */
  railTop: number;
  /** The optic's own centre along the barrel axis (the holo window). */
  mountZ: number;
  /** The rear and front back-up iron stations. */
  ironRearZ: number;
  ironFrontZ: number;
  /**
   * How far past `mountZ` this weapon's top deck stands at rail height — the
   * far end of its rail, or whatever is as high beyond it — when that is short
   * of `RAIL_REACH`. Every sight but the irons is carried on it (`reachOf`), so a
   * short rail buys lower sights instead of ones solved against a rail the
   * weapon does not have. The picture through each is unchanged: its cone is
   * fixed against `RAIL_REACH`, and only the height it stands at moves. The
   * folded front leaf counts — it stands on the rail. Absent is `RAIL_REACH`,
   * so a weapon saying nothing is unaffected; stating one LONGER than the rail
   * runs is always safe.
   */
  reach?: number;
}

/**
 * How far the eye sits behind a sight's own centre, in WEAPON units — the one
 * number every size here is measured against.
 *
 * An optic is only ever seen through, so what matters about it is angular: the
 * bore's half-angle at the eye is `radius / eyeDistance`, and NOTHING else
 * about the sight picture is a length. Halve an optic and halve the distance
 * the eye is held at, and the picture through it is identical to the pixel
 * while the thing bolted to the weapon is half the size. **So this distance is
 * what sets an optic's real size**, at the kit's 1.4 units a metre, and
 * `docs/weapons.md` has the table of what each is held to.
 *
 * `CONFIG.sights[id].eyeRelief` is in the CAMERA's frame and the weapon is
 * drawn at `viewmodel.scale`, so the conversion is that scale — see
 * `ViewModel.applyFit`, which derives the aimed pose from the same two numbers
 * in the other direction.
 */
export const eyeDistance = (id: SightId): number =>
  CONFIG.sights[id].eyeRelief / CONFIG.viewmodel.scale;

/**
 * Rises above the rail. Each is the LOWEST its own optic can be carried, and
 * for the two tube sights the floor is the same thing: the cone the eye sees
 * through the sight spreads with distance, and where it spreads far enough it
 * runs onto the weapon's own top deck — the rifle's rail runs out to 0.52 with
 * a folded iron leaf standing near the end of it. A sight lower than this puts
 * the gun in its own picture. The irons have no such floor, because what you
 * see under the front post through a rear aperture IS the weapon — theirs is
 * BEHIND them instead: the aperture's cone runs back over the stock, and every
 * weapon here brings its comb DOWN under it (`ironSightFloor`) rather than
 * carrying its irons up.
 *
 * Every one but the irons' is SOLVED from its sight's cone against the weapon's
 * own rail (`winRiseOf`, `reflexRiseOf`, `dot2RiseOf`, `prismRiseOf`,
 * `scopeRiseOf`, `longRiseOf`), and on the longest rails they come out between
 * 37 and 50 mm — a real mount's height.
 */
const IRON_RISE = 0.036;
/**
 * The prism's, and a quarter lower than it was (0.096), which is a choice
 * about the PICTURE and not only the mount: this rise is what pays for
 * `PRISM_CONE`, so it came down by bringing the cone in from 0.1039 to 0.0775.
 * The shorter eye relief (0.18 to 0.16) bought almost none of it — the cone's
 * run to the rail's far end is mostly `RAIL_REACH`, not the eye.
 */
const PRISM_RISE = 0.069;
/**
 * The far end of the longest rail any weapon here offers, as a depth past the
 * optic's own mount — the DMR's and the sniper's, both of which run to z = 0.57
 * off a `mountZ` of 0.02. It is a bound on the RAIL and not on the weapon: the
 * sniper is a quarter longer than the DMR and stops its rail in the same place,
 * because past this every optic's cone is over barrel rather than over ribs.
 *
 * This is the number every rise above is really solving against, and it was
 * worked out by hand three times before it was written down: a sight's view
 * cone spreads with distance, and where it spreads far enough it runs onto the
 * weapon's own top deck. A cone that clears the rail HERE clears everything
 * forward of it too, because past the rail there is nothing left standing as
 * high — the gas block, the barrel and the flash hider are all well under it.
 * The sniper's brake is the one that is not, its bore being so close under its
 * rail, and it is put away behind glass instead (`WeaponParts.muzzleDevice`).
 *
 * So a new optic's rise and its cone are ONE decision, not two:
 *
 *     rise >= cone * (eyeDistance(id) + RAIL_REACH - <its ocular offset>)
 *
 * and the margin left over is how much daylight there is under the picture.
 * Break it and the far ribs of the rail sit in the bottom of the sight.
 *
 * **It is an inequality and not an equation, and on a short rail it stops
 * binding**: what the rise answers to there is the BELL, which has to stand
 * clear of the rail under it. The two scopes take whichever is higher.
 */
const RAIL_REACH = 0.55;

/** This weapon's own reach — see `OpticMount.reach`. */
const reachOf = (mount: OpticMount): number => mount.reach ?? RAIL_REACH;

/**
 * THE SIZE OF THE THREE OPTICS AN EYE IS CLOSE TO, AS A MULTIPLE OF THE SIZE
 * THEY WERE DRAWN AT — and the reason none of their lengths is a free number.
 *
 * The holo, the reflex and the irons were drawn for an eye held a rifle's
 * length back (0.613, 0.452 and 0.532 weapon units, `DRAWN_AT`), which is what made
 * each of them two to three times the size of the real thing against the
 * weapon it stood on — and the weapon sat out at arm's length to be aimed.
 * Every length in the three builders is written at that size and multiplied
 * by its factor, so the eye relief in `CONFIG.sights` can be brought in and
 * the sight comes down with it: the picture through it is the same angle, and
 * the hardware is the size of an optic. The rise under each is SOLVED rather
 * than scaled (`winRiseOf`, `reflexRiseOf`), because the cone it has to clear
 * runs to the far end of a rail that did not get any shorter.
 *
 * The magnified sights are sized off `eyeDistance` directly and need none of
 * this.
 */
const DRAWN_AT = { holo: 0.613, reflex: 0.452, iron: 0.532 } as const;
const HOLO_K = eyeDistance("holo") / DRAWN_AT.holo;
const REFLEX_K = eyeDistance("reflex") / DRAWN_AT.reflex;
const IRON_K = eyeDistance("iron") / DRAWN_AT.iron;

/**
 * The holo's clear bore and wall. The shooter looks PAST the wall, so every
 * millimetre of it costs sight picture — keep it near the outline width and
 * let the bore carry the size. Outer radius is `(BORE + WALL * 2) / 2`, which
 * is what the turrets and the mount stand off from.
 *
 * The bore is `2 * eyeDistance("holo") * tan(half-angle)`, and the half-angle
 * is what the window is FOR — about 3.3 deg, a window a fifth of the screen
 * high, wide enough to find a target through and small enough that the housing
 * is not the largest thing on the weapon.
 */
const BORE = 0.072 * HOLO_K;
const WALL = 0.007 * HOLO_K;

/**
 * The holo's rise, solved: the lowest the window can be carried with its
 * lower edge's ray clearing the far end of THIS weapon's rail (`reachOf`) by
 * `HOLO_FLOOR_GAP`. The
 * cone is the bore's own half-angle at the eye, which does not change as the
 * optic is scaled — so a smaller sight stands on a taller saddle, the way a
 * real one is carried on a riser.
 */
const HOLO_FLOOR_GAP = 0.008;
const winRiseOf = (mount: OpticMount): number =>
  (BORE / 2 / eyeDistance("holo")) * (eyeDistance("holo") + reachOf(mount)) + HOLO_FLOOR_GAP;

/**
 * The two iron stations share a bore, which is what gives the picture its
 * depth: the rear ring is a third of the eye's distance to the front one, so
 * it reads as twice the size and the front sight's three prongs stand inside
 * it with room around them. The rise
 * does NOT scale with it: a real aperture stands its own height over the rail
 * however small the ring is, and the bases simply grow to meet it.
 */
const IRON_BORE = 0.048 * IRON_K;

/**
 * The reflex's window, and the frame around it. Rectangular rather than round,
 * which is the whole silhouette: there is no tube here, so the frame is the
 * only thing between the eye and the world and it is kept to `REFLEX_FRAME`
 * either side of the glass.
 *
 * The HEIGHT is therefore not authored: it is `REFLEX_CONE` at the eye, and the
 * rise under it is `RAIL_REACH` solved for with `REFLEX_FLOOR_GAP` of daylight
 * left under the picture. Written as numbers instead they would go quietly
 * wrong the first time the eye relief moved. The
 * WIDTH is free — nothing on a weapon stands out sideways — so it is simply
 * wider than it is tall, the way a reflex lens is.
 */
const REFLEX_WIN_W = 0.076 * REFLEX_K;
const REFLEX_FLOOR_GAP = 0.005 * REFLEX_K;
/**
 * The window's half-height as an ANGLE at the eye — the one number the reflex's
 * picture is — and the rise and the height both solved from it: the rise is
 * the lowest that clears the rail's far end by `REFLEX_FLOOR_GAP`, and the
 * window is that angle at the eye's own distance.
 */
const REFLEX_CONE = 0.0669;
const reflexRiseOf = (mount: OpticMount): number =>
  REFLEX_CONE * (eyeDistance("reflex") + reachOf(mount)) + REFLEX_FLOOR_GAP;
const REFLEX_WIN_H = 2 * REFLEX_CONE * eyeDistance("reflex");
const REFLEX_FRAME = Math.max(0.004, 0.006 * REFLEX_K);
/**
 * The sight's own body: a low DECK the window stands at the front of, 40 mm
 * long with the emitter on it behind the glass, which is a pistol dot's shape
 * and the whole of what tells it from a pane on a post. `REFLEX_DECK_BACK` is
 * how far it runs behind the window; it is under the window's lower edge all
 * the way, and the line of sight to that edge rises toward the eye.
 */
const REFLEX_DECK_BACK = 0.045;
const REFLEX_DECK_FRONT = 0.011;
const REFLEX_DECK_H = 0.011;

/**
 * The 3.5x scope. A telescope here is a real tube the eye looks down — there
 * is no post-process, and its lens is a face only the front of it has
 * (`OpticKit.lens`) — so how much of the frame is clear glass is
 * decided by the rim's angular size, and the bore has to be wide enough to be
 * worth looking through: `SCOPE_CONE` is the tangent of the half-angle that
 * buys, and at these numbers the picture is a circle six tenths of the screen
 * high.
 *
 * A straight tube is the WORST shape to spend that on: a cylinder wide enough
 * not to clip the cone at the objective is far wider than the cone needs at
 * the eyepiece. So the BORE is cut in the steps `SCOPE_STEPS` lists, each
 * only as wide as the cone is at ITS far rim, and the housing turned round them
 * has an ACOG's own three diameters — a slim eyepiece, a body and a bell —
 * rather than an even taper, which reads as a cone.
 *
 * **The size is a TA11's**: 43 mm across the bell, 47 over the hood, 14 cm
 * long. The cone and the rise are one decision (`RAIL_REACH`), and this cone is
 * what brings the sight to 50 mm over the longest rail.
 */
const SCOPE_CONE = 0.09;
const SCOPE_WALL = 0.004;
const SCOPE_HOOD_WALL = 0.0035;
/**
 * Facets round the two scopes' tubes and round the other round sights', which
 * the PICTURE decides and not the housing: aimed, the far rim is a circle up to
 * four fifths of the frame high, and at eighteen sides its corners can be
 * counted. At these the flats are under a pixel deep on a 1080-line display.
 */
const TUBE_SIDES = 48;
const ROUND_SIDES = 40;
/** …and round a housing that is only ever seen from outside, where it is a few dozen pixels across. */
const HOUSING_SIDES = 28;
/**
 * The mirror coating on the reflex's and the holo's glass, which throws the dot
 * back at the eye and the red of the sky at everybody else: it is drawn on a face
 * that looks forward, so the shooter never has it in the picture.
 */
const COAT = glassLook("#b4481f", 0.42);
/**
 * The ocular rim, and the far rim of each step of the tube, relative to
 * `mountZ`. LENGTH costs the picture nothing: every bore is `SCOPE_CONE` times
 * the distance from the eye, so what a longer tube costs is a wider bell.
 */
const SCOPE_OCULAR_DZ = -0.08;
const SCOPE_STEPS = [-0.048, -0.012, 0.03, 0.08] as const;
const SCOPE_OBJECTIVE_DZ = SCOPE_STEPS[3];
/** The daylight left between a scope's lower ray and the far end of the rail. */
const SCOPE_FLOOR_GAP = 0.0025;
/** The least a scope's bell stands off the rail it is over. */
const BELL_CLEAR = 0.008;

/**
 * The clear bore a scope section ending `dz` from the sight centre must carry,
 * so that its far rim sits exactly on the view cone.
 */
const scopeBore = (dz: number): number =>
  2 * SCOPE_CONE * (eyeDistance("scope") + dz - SCOPE_OCULAR_DZ);

/** The 3.5x's rise on this weapon: its cone over the rail, or its hood off it. */
const scopeRiseOf = (mount: OpticMount): number =>
  Math.max(
    SCOPE_CONE * (eyeDistance("scope") + reachOf(mount) - SCOPE_OCULAR_DZ) + SCOPE_FLOOR_GAP,
    scopeBore(SCOPE_OBJECTIVE_DZ) / 2 + SCOPE_WALL + SCOPE_HOOD_WALL + BELL_CLEAR,
  );

/**
 * The 2.5x prism. Built the same way as the scope — a stepped bore that
 * circumscribes the view cone — and everything different about it comes out of
 * one fact: a lower magnification is a WIDER aimed FOV, so filling the same
 * share of the screen needs a wider cone, and a wider cone needs either a
 * taller mount or a shorter body.
 *
 * It buys the second: a prism is a glass block with a short air path either side
 * of it, and this is that shape rather than a shrunken telescope.
 *
 * `PRISM_CONE` is then not a choice at all — it is whatever `PRISM_RISE` will
 * pay for against `RAIL_REACH`, solved rather than written the way the reflex's
 * window is. It works out at 0.0775: in screen terms a circle 0.38 of the
 * frame high, still wider than the green dot's three tenths and well inside
 * the scope's six. **It is a NARROWER cone of actual world than the scope's
 * (4.4 deg against 5.1)**, which is the wrong way round for the optic that
 * magnifies less, and is paid on purpose: at 0.104 it stands a quarter higher
 * on every long rail.
 */
/**
 * The prism is ONE round body, eyepiece to bell, drawn from the Primary Arms
 * SLx and the Spitfire: a knurled dioptre ring on the eyepiece, a stepped body
 * with a collar round its middle for the three controls, and a bell with a
 * steel lip. Every radius is `prismBore` plus a wall at the step's FAR rim, so
 * the body circumscribes the cone and the picture is the cone's.
 *
 * `PRISM_EYEPIECE_DZ` is where the eyepiece's own section ends and the body's
 * `PRISM_SECTIONS` steps begin; the last of them is the bell.
 */
const PRISM_OCULAR_DZ = -0.05;
const PRISM_EYEPIECE_DZ = -0.03;
const PRISM_OBJECTIVE_DZ = 0.045;
const PRISM_SECTIONS = 3;
const PRISM_FLOOR_GAP = 0.0025;
export const PRISM_CONE =
  (PRISM_RISE - PRISM_FLOOR_GAP) /
  (eyeDistance("prism") + RAIL_REACH - PRISM_OCULAR_DZ);

/**
 * The prism's rise on this weapon: `PRISM_RISE` is the rise on the longest
 * rail and what fixes the cone, and this is the same inequality solved against
 * the weapon's own reach — `dot2RiseOf`'s reasoning exactly.
 */
const prismRiseOf = (mount: OpticMount): number =>
  PRISM_CONE * (eyeDistance("prism") + reachOf(mount) - PRISM_OCULAR_DZ) + PRISM_FLOOR_GAP;

/** `scopeBore`'s twin: the clear bore the prism must carry at `dz`. */
const prismBore = (dz: number): number =>
  2 * PRISM_CONE * (eyeDistance("prism") + dz - PRISM_OCULAR_DZ);

/**
 * The 2x green dot. The prism's solve one size down — a stepped bore around a
 * cone that `DOT2_RISE` pays for against `RAIL_REACH`.
 *
 * **It is the SMALLER of the two**, 40 mm across at the shade against the
 * prism's 47: a 2x carries less glass than a 2.5x, and a dot sight fatter than
 * a prism reads as a scope standing on a post. The cone comes out at about
 * 0.078, which at 2x is a circle three tenths of the screen high: wider than
 * the holo's window, smaller than the prism's picture, the order the
 * magnifications are in. The rise and the tube's girth both scale with it, so
 * it is the number to move if the sight is ever to change size again.
 *
 * `DOT2_RISE` is the rise on the LONGEST rail, and it is what fixes the cone —
 * the picture — for every weapon. What a weapon actually carries it at is
 * `dot2RiseOf`, the same inequality solved against that weapon's own
 * `OpticMount.reach`: on a short rail the cone reaches nothing at rail height
 * until much nearer the eye, so the sight comes down by the difference. On the
 * rifle, the DMR, the sniper and the LMG the binding part is the muzzle device
 * or the front sight base, not the rail, and none of them has any to give.
 *
 * Three sections rather than two, for the prism's reason (`PRISM_SECTIONS`): each
 * step is only as proud of the cone as its own length, so the eyepiece end is
 * the slim end of a taper rather than a can the width of the objective.
 */
const DOT2_RISE = 0.064;
const DOT2_WALL = 0.0035;
const DOT2_SECTIONS = 3;
const DOT2_OCULAR_DZ = -0.04;
const DOT2_OBJECTIVE_DZ = 0.04;
const DOT2_FLOOR_GAP = 0.0025;
const DOT2_CONE =
  (DOT2_RISE - DOT2_FLOOR_GAP) /
  (eyeDistance("greenDot") + RAIL_REACH - DOT2_OCULAR_DZ);
/** The green dot's rise on this weapon — see `DOT2_RISE`. */
const dot2RiseOf = (mount: OpticMount): number =>
  DOT2_CONE * (eyeDistance("greenDot") + reachOf(mount) - DOT2_OCULAR_DZ) +
  DOT2_FLOOR_GAP;
/** Where the green dot's reticle hangs, relative to `mountZ`, and how far that is from the eye. */
const DOT2_RET_DZ = DOT2_OBJECTIVE_DZ - 0.02;
const DOT2_RET_AT = eyeDistance("greenDot") + DOT2_RET_DZ - DOT2_OCULAR_DZ;
/**
 * The dot, and the one colour on any reticle here that is not `RETICLE`. **A
 * mark is a SUBTENSE and is written as one** — radians at the eye times how far
 * from it the mark hangs — so a reticle covers the same of the world whatever
 * size its optic is. This is 4.2 mrad, a torso at 120 m and ~9 px on a
 * 1080-line display, against the holo dot's 5.2 and the reflex's 6.2, and green
 * so its picture is told apart from the red of every other sight.
 */
const DOT2_DOT = 0.0042 * DOT2_RET_AT;
const DOT2_COLOUR = "#3dff6e";
/**
 * The black posts around the dot (`postReticle`). `DOT2_LINE` is their weight:
 * 1.3 mrad, about 3 px on a 1080-line display — a hairline that still survives
 * the frame. `DOT2_GAP` is where each post stops short of the axis, as
 * a share of the picture's radius; it leaves an open ring about fourteen
 * dot-widths across around the dot. `DOT2_HASHES` are where the ticks cross
 * each post, as shares of the same radius.
 */
const DOT2_LINE = 0.0013 * DOT2_RET_AT;
const DOT2_GAP = 0.3;
const DOT2_HASHES = [0.45, 0.6, 0.75] as const;

/** `scopeBore`'s twin: the clear bore a green-dot section ending at `dz` carries. */
const dot2Bore = (dz: number): number =>
  2 * DOT2_CONE * (eyeDistance("greenDot") + dz - DOT2_OCULAR_DZ);

/**
 * The 6x long scope. Built exactly as the 3.5x is — a stepped bore
 * circumscribing the view cone, in two rings — with a 6x42's proportions: an
 * eyepiece, a 34 mm main tube, a turret saddle a little stouter than it, and a
 * flare to a bell 58 mm across and 29 cm from the rubber.
 *
 * **At 6x the picture is bounded by the SCREEN and not by the rail.** A higher
 * magnification is a NARROWER aimed FOV (`sights.ts` derives it), so the same
 * angular cone fills more of the frame, and a cone solved from a rise the way
 * `PRISM_CONE` is would come out past the screen's own half-height: a sight
 * picture with no rim in it at all, which is not a scope, it is the absence of
 * one. So this number is authored against the frame and the rise follows.
 *
 * 0.07 is 0.82 of the screen's half-height at 6x, against the 3.5x scope's
 * 0.62 and the prism's 0.38 — the reading being that a bigger, heavier optic
 * shows you MORE of the frame, not less, and that the tunnel is the 3.5x's
 * character rather than a tax every scope owes.
 */
const LONG_CONE = 0.07;
const LONG_WALL = 0.0035;
/** How far the bell's own sleeve stands proud of the last section. */
const LONG_BELL_WALL = 0.0015;
/**
 * The ocular rim and the far rim of each step, relative to `mountZ`: the
 * eyepiece, the main tube, the saddle the turrets stand on, the flare, and the
 * bell. It clears every charging handle in the kit by height: they all
 * sit under the rail it is mounted on.
 */
const LONG_OCULAR_DZ = -0.14;
const LONG_STEPS = [-0.075, -0.012, 0.036, 0.07, 0.095, 0.12, 0.145, 0.21] as const;
const LONG_OBJECTIVE_DZ = LONG_STEPS[7];

/** `scopeBore`'s twin again: the clear bore a 6x section ending at `dz` carries. */
const longBore = (dz: number): number =>
  2 * LONG_CONE * (eyeDistance("longScope") + dz - LONG_OCULAR_DZ);

/** The 6x's rise on this weapon: its cone over the rail, or its bell off it. */
const longRiseOf = (mount: OpticMount): number =>
  Math.max(
    LONG_CONE * (eyeDistance("longScope") + reachOf(mount) - LONG_OCULAR_DZ) + SCOPE_FLOOR_GAP,
    longBore(LONG_OBJECTIVE_DZ) / 2 + LONG_WALL + LONG_BELL_WALL + BELL_CLEAR,
  );

/**
 * The 6x reticle's line weight and the floating dot's diameter, as subtenses
 * (`DOT2_DOT`) at `LONG_RET_AT` from the eye.
 *
 * **A length here converts straight into how much of the WORLD it hides.** At
 * 2.0 mrad of line and 3.7 of dot, the dot alone covers a half-metre torso at
 * 137 m and the crosshair does at 251, which is inside the band the one weapon
 * wearing this optic exists for: a shooter cannot hold on what the mark is
 * standing on top of, and at 6x that is not a fine reticle drawn slightly heavy
 * — it is the target. 0.83 and 1.50 mrad is a torso at 600 m and at 334 m, and
 * the dot stays 1.8x the line so it still reads as a floating dot rather than
 * as a junction.
 *
 * The floor under them is the SCREEN and not the arithmetic: 5 px and 9 px on
 * a 1080-line display, and this mesh is emissive, so the glow layer carries
 * what is left of the weight the geometry has given up. Thinner than this is a
 * reticle that shimmers on a bright map rather than one that is finer. (The
 * 3.5x's black posts are finer still on screen, and can be: a dark line on
 * a lit picture needs no glow to hold it up.)
 */
const LONG_RET_DZ = LONG_OBJECTIVE_DZ - 0.075;
const LONG_RET_AT = eyeDistance("longScope") + LONG_RET_DZ - LONG_OCULAR_DZ;
const LONG_RET_ARM = 0.00083 * LONG_RET_AT;
const LONG_RET_DOT = 0.0015 * LONG_RET_AT;

/** What `postReticle` draws in: an unlit black, the one dark reticle colour. */
const POSTS = "#000000";

/**
 * The 3.5x's posts. The same three as the green dot's, meeting at a small
 * gap — 0.07 of the picture's radius, 6 mrad either side of the axis, a
 * torso's width at 80 m — with a very small BLACK dot in it. The gap alone
 * leaves the aim point implied, which the eye finds but has to look for; the
 * dot states it and, at 1.9 mrad, still covers less than a torso at 250 m. The
 * line is the green dot's 1.3 mrad.
 */
const SCOPE_RET_DZ = SCOPE_OBJECTIVE_DZ - 0.035;
const SCOPE_RET_AT = eyeDistance("scope") + SCOPE_RET_DZ - SCOPE_OCULAR_DZ;
const SCOPE_RET_LINE = 0.0013 * SCOPE_RET_AT;
const SCOPE_RET_GAP = 0.07;
const SCOPE_RET_HASHES = [0.3, 0.45, 0.6] as const;
const SCOPE_RET_DOT = 0.0019 * SCOPE_RET_AT;

/**
 * The height a weapon's own geometry must stay UNDER at depth `z`, if it is not
 * to eat into the iron sight picture.
 *
 * What the eye gets through an aperture is the cone from the eye to the rear
 * ring's bore, and anything standing into that cone between the two takes a
 * bite out of the picture — enough of it and the picture is gone. The eye sits
 * `eyeDistance("iron")` behind the rear station (that is exactly what
 * `ViewModel.applyFit` puts it at), so the cone's lower edge is the straight
 * line from there to the bore's lower rim; this is that line at `z`.
 *
 * Exported because a stock is the one part of a weapon that lives BEHIND its
 * own rear sight, which makes it the one part whose height is not free — see
 * the comb in `DmrModel`, which is what this was written for. Forward of the
 * rear station the same cone runs onto the rail and the front sight's own
 * base, and that is not a fault: what you see under the post through an
 * aperture is meant to be the weapon.
 */
export function ironSightFloor(mount: OpticMount, z: number): number {
  const eyeBack = eyeDistance("iron");
  return (
    mount.railTop +
    IRON_RISE -
    (IRON_BORE / 2) * ((z - mount.ironRearZ + eyeBack) / eyeBack)
  );
}

/**
 * Builds every optic onto one weapon and returns them keyed by id, with every
 * mesh they added.
 *
 * Called with the weapon already merged, so `build`'s colour groups are empty
 * and each optic's parts land in its own meshes.
 */
export function buildOptics(
  build: WeaponBuild,
  mount: OpticMount,
  prefix: string,
): { sights: Record<SightId, SightAssembly>; meshes: ViewSegment[] } {
  const b = build;
  const kit = new OpticKit(b);
  const rail = mount.railTop;
  const ironY = rail + IRON_RISE;
  const winY = rail + winRiseOf(mount);
  const scopeY = rail + scopeRiseOf(mount);
  const reflexY = rail + reflexRiseOf(mount);
  const prismY = rail + prismRiseOf(mount);
  const dot2Y = rail + dot2RiseOf(mount);
  const longY = rail + longRiseOf(mount);
  const winZ = mount.mountZ;
  /** The back-up irons under an optic. `front` is off where the picture's cone would run onto the front leaf (`RAIL_REACH`). */
  const foldedIrons = (front: boolean): void =>
    kit.foldedIrons(rail, mount.ironRearZ, front ? mount.ironFrontZ : null);
  /** A housing turned on a sight's axis at height `y`, its stations measured from the mount. */
  const housing = (name: string, color: string, section: readonly TurnedPoint[], y: number, sides: number): void => {
    b.turned(name, color, section, sides, 0, y, winZ);
  };
  /** Glass that is seen through: its own colour and alpha, out of the ink and the bloom, which would lay a haze over the one thing a sight keeps clear. */
  const pane = (name: string, geometry: GeometryBuffer, node: Joint, y: number, z: number, look: ViewGlass): ViewSegment => {
    const glass = toSegment(new Part(`${prefix}_${name}`, geometry));
    glass.role = "glass";
    b.hang(glass, node);
    glass.position.set(0, y, z);
    // Not optional: our renderer reads the glass's colour and alpha off it
    // (`Game.buildViewDraw`), and a glass with none cannot be drawn.
    glass.glass = look;
    glass.metadata = { noInk: true, noGlow: true };
    return glass;
  };

  /**
   * Irons: a rear aperture and a three-pronged front sight, each flipped up off
   * a clamp of its own — a post between two protective ears on one fork, rather
   * than a second ring, so the picture is ONE circle with the front sight standing
   * in it. The post's TIP and the aperture's centre both sit on `ironY`, which is
   * where the sight centre goes — so aiming lines all three up at once and the
   * picture is right by construction.
   */
  const buildIron = (node: Joint): Vector3 => {
    // Everything under the front post stands from the rail to the BORE's floor,
    // never into it. The bore's lower edge is only a few millimetres above the
    // receiver from the eye's point of view, so a base sized by hand blocks the
    // bottom of the aperture — which reads as a sight with a bite taken out of it.
    const k = IRON_K;
    const r = IRON_BORE / 2;
    const floor = ironY - r;
    // Rear: a ring lying in a leaf's shoulders, hinged on a pin across the clamp.
    // The ring's section is ROUNDED in turns of thirty degrees, so no edge of it is
    // sharp enough to be worn: on a band this narrow the two edges' strokes meet
    // and break up into a chain.
    const rearZ = mount.ironRearZ;
    const rOut = r + 0.0055 * k;
    const deep = 0.005 * k;
    kit.clamp("ironRearBase", rail, rearZ - 0.0125, rearZ + 0.03, 0.0088);
    const [c0, c1] = [0.0011, 0.0011 * 0.366];
    const quarter = [[c0, 0], [c1, c1], [0, c0]] as const;
    const ring: TurnedPoint[] = [
      ...quarter.map(([dz, dr]): TurnedPoint => [deep - dz, rOut - dr]),
      ...quarter.map(([dz, dr]): TurnedPoint => [deep - dr, r + dz]),
      ...quarter.map(([dz, dr]): TurnedPoint => [-deep + dz, r + dr]),
      ...quarter.map(([dz, dr]): TurnedPoint => [-deep + dr, rOut - dz]),
    ];
    b.turned("ironRearRing", kit.black, [...ring, ring[0]], 40, 0, ironY, rearZ);
    const lie = r + 0.0028 * k;
    const bed = Array.from({ length: 11 }, (_, i): ProfilePoint => {
      const a = -0.86 + (i / 10) * 1.72;
      return [Math.sin(a) * lie, ironY - Math.cos(a) * lie];
    });
    const shoulder = [Math.sin(0.86) * (rOut - 0.0004), ironY - Math.cos(0.86) * (rOut - 0.0004)] as const;
    kit.section("ironRearLeaf", kit.black, [
      [-0.0122, rail + 0.0065],
      [0.0122, rail + 0.0065],
      [0.0122, rail + 0.0135],
      [shoulder[0], shoulder[1]],
      ...[...bed].reverse(),
      [-shoulder[0], shoulder[1]],
      [-0.0122, rail + 0.0135],
    ], rearZ - 0.0042 * k, rearZ + 0.0042 * k, 0.0005);
    b.pin("ironRearHinge", kit.black, 0.0062, 0.0305, 0, rail + 0.0105, rearZ + 0.0056);
    for (let i = 0; i < 4; i++) {
      b.box("ironRearRib", kit.lining, 0.0195, 0.0006, 0.0014, 0, rail + 0.0089, rearZ + 0.0145 + i * 0.0034);
    }
    kit.cap("ironWindage", "right", 0.0122, rail + 0.0112, rearZ, { r: 0.0048, h: 0.0062, teeth: 14 });
    kit.bolt("ironRearBolt", "left", -0.0203, rail + 0.0018, rearZ + 0.0085);

    // Front: a fork, its ears standing well proud of the post and flaring outward
    // so they read as a guard around it, and well inside the bore's radius so the
    // rear ring frames all three with daylight to spare. The post rises to the
    // axis; the bead on its tip is the aim point — a tritium dot, and the only
    // thing on this sight that is visible against a dark treeline.
    const frontZ = mount.ironFrontZ;
    kit.clamp("ironFrontBase", rail, frontZ - 0.024, frontZ + 0.0125, 0.0088);
    const earX = 0.017 * k;
    const ear: HalfSection = [
      [0.0122, rail + 0.0065],
      [0.013, floor - 0.0055],
      [earX + 0.0021, floor + 0.0005],
      [earX + 0.0022, floor + 0.0095],
      [earX + 0.0026, floor + 0.0155],
      [earX + 0.0041, floor + 0.0215],
      [earX + 0.0068, floor + 0.0269],
      [earX + 0.0047, floor + 0.0281],
      [earX + 0.0019, floor + 0.0231],
      [earX - 0.0003, floor + 0.0166],
      [earX - 0.0011, floor + 0.0098],
      [earX - 0.0017, floor + 0.0034],
      [earX - 0.0042, floor + 0.0004],
    ];
    kit.section("ironFork", kit.black, [
      ...ear.map(([x, y]): ProfilePoint => [-x, y]).reverse(),
      ...ear,
    ], frontZ - 0.0036, frontZ + 0.0036, 0.0006);
    b.pin("ironFrontHinge", kit.black, 0.0062, 0.0305, 0, rail + 0.0105, frontZ - 0.0068);
    for (let i = 0; i < 4; i++) {
      b.box("ironFrontRib", kit.lining, 0.0195, 0.0006, 0.0014, 0, rail + 0.0089, frontZ - 0.021 + i * 0.0034);
    }
    kit.bolt("ironFrontBolt", "left", -0.0203, rail + 0.0018, frontZ - 0.0055);
    // The post, on the wheel it is screwed up and down by.
    b.knurl("ironPostWheel", METAL, 8, 0.0052, 0.0042, -0.0006, 0.0016, kit.out("ironPostAt", "up", 0, floor, frontZ));
    const postH = ironY - floor;
    b.box("ironPost", METAL, 0.005 * k, postH, 0.007 * k, 0, floor + postH / 2, frontZ);
    b.merge("iron", node);
    const bead = b.lit(
      new Part(`${prefix}_ironBead`, createSphere({ diameter: 0.005 * IRON_K, segments: 6 })),
      node,
    );
    bead.position.set(0, ironY, mount.ironFrontZ);
    // The eye reference is the REAR aperture: that is the hole you look
    // through, and the front post lands on the axis behind it for free.
    return new Vector3(0, ironY, mount.ironRearZ);
  };

  /**
   * The miniature reflex sight: a low body whose sides sweep up into a hood round
   * one window, as an RMR's and a Docter's do, with one lit dot on the axis and a
   * canted lens behind it, on a skeleton riser.
   *
   * The frame is the whole design. There is no tube and no rear ring, so the
   * only thing this sight puts in the picture is `REFLEX_FRAME` of wall around
   * a window wider than the holo's bore — which is what makes it the choice
   * for a fight already inside a room, where what you can see PAST the sight
   * is worth more than what you can see through it.
   */
  const buildReflex = (node: Joint): Vector3 => {
    // The rear leaf only. The window is lower than the holo's and its cone is
    // wider, so a standing front leaf sits about a millimetre inside the
    // bottom of the picture — the same call the scope makes, one size down.
    foldedIrons(false);
    const halfW = REFLEX_WIN_W / 2;
    const halfH = REFLEX_WIN_H / 2;
    const f = REFLEX_FRAME;
    const side = halfW + f;
    // The riser is whatever is LEFT between the clamp and the deck: the rise is
    // the constrained number, so anything with a height of its own here fights
    // it. On a short rail nothing is left, and the deck sits on its clamp.
    const bodyTo = reflexY - halfH;
    const deckFrom = Math.max(rail + 0.0065, bodyTo - REFLEX_DECK_H);
    const clampTop = Math.min(0.0095, deckFrom - rail + 0.001);
    const back = winZ - REFLEX_DECK_BACK;
    const front = winZ + REFLEX_DECK_FRONT;
    kit.clamp("reflexClamp", rail, back + 0.003, front - 0.001, clampTop);
    const riserFrom = rail + clampTop;
    // Two pillars and a web between them with a window through it, so the riser is
    // a frame from the side and a waist from behind.
    const shape = { head: side - 0.0035, waist: 0.0105, foot: 0.0158 } as const;
    kit.pedestal("reflexPillar", deckFrom, riserFrom, back + 0.004, back + 0.0165, shape);
    kit.pedestal("reflexPillar", deckFrom, riserFrom, front - 0.0145, front - 0.002, shape);
    const room = deckFrom - riserFrom;
    if (room > 0.0015) {
      const [z0, z1, y0, y1] = [back + 0.0155, front - 0.0135, riserFrom - 0.0005, deckFrom + 0.0005];
      const cut = Math.min(0.004, room * 0.22);
      const hole: ProfilePoint[] = [
        [z0 + 0.002, y0 + cut * 1.6], [z0 + 0.002 + cut, y0 + cut * 0.6], [z1 - 0.002 - cut, y0 + cut * 0.6], [z1 - 0.002, y0 + cut * 1.6],
        [z1 - 0.002, y1 - cut * 1.6], [z1 - 0.002 - cut, y1 - cut * 0.6], [z0 + 0.002 + cut, y1 - cut * 0.6], [z0 + 0.002, y1 - cut * 1.6],
      ];
      b.slab("reflexWeb", kit.black, [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], 0.012, 0.0004, 0, b.frame, room > 0.008 ? [hole] : []);
    }
    // The deck: its back edge is ramped down and its top falls a millimetre from
    // the window, so from the eye it is a surface seen edge on under the glass.
    b.slab(
      "reflexDeck",
      kit.black,
      [
        [back + 0.0015, deckFrom],
        [front - 0.0015, deckFrom],
        [front, deckFrom + 0.0015],
        [front, bodyTo - 0.0035],
        [winZ + 0.0035, bodyTo],
        [winZ - 0.006, bodyTo],
        [back + 0.006, bodyTo - 0.0015],
        [back, bodyTo - 0.0055],
      ],
      side * 2,
      0.0009,
    );
    // The hood, drawn end on round the window and grown BACKWARD from it, so its
    // front edge is where the picture's always was. Its top corners stand up as
    // the two ears an RMR takes a fall on.
    const hood: HalfSection = [
      [0, reflexY + halfH + f - 0.0002],
      [halfW - 0.0072, reflexY + halfH + f - 0.0002],
      [halfW - 0.0045, reflexY + halfH + f + 0.0014],
      [side - 0.0042, reflexY + halfH + f + 0.0014],
      [side, reflexY + halfH - 0.0006],
      [side, bodyTo - 0.002],
    ];
    kit.section("reflexHood", kit.black, [
      ...hood,
      ...hood.slice(1).map(([x, y]): ProfilePoint => [-x, y]).reverse(),
    ], winZ - 0.0085, winZ + 0.0035, 0.0007, [[
      [halfW, bodyTo - 0.0003],
      [halfW, reflexY + halfH - 0.0022],
      [halfW - 0.0022, reflexY + halfH],
      [-halfW + 0.0022, reflexY + halfH],
      [-halfW, reflexY + halfH - 0.0022],
      [-halfW, bodyTo - 0.0003],
    ]]);
    // The flanks, sweeping up off the deck to the hood. Each is no thicker than
    // the frame and outside it, so from the eye it is that wall seen edge on.
    const sweep = Array.from({ length: 8 }, (_, i): ProfilePoint => {
      const t = i / 7;
      return [winZ - 0.008 - t * 0.0285, bodyTo - 0.001 + (REFLEX_WIN_H - 0.0015) * (1 - t) ** 2.1];
    });
    for (const s of [-1, 1] as const) {
      b.slab("reflexFlank", kit.black, [[winZ - 0.036, bodyTo - 0.003], [winZ - 0.0075, bodyTo - 0.003], ...sweep], f - 0.0006, 0.0006, s * (halfW + f / 2 + 0.0003));
      // A brightness button either side, under the thumb.
      const x = s * side;
      const [z, y] = [winZ - 0.0265, (deckFrom + bodyTo) / 2 - 0.0006];
      b.slab("reflexButton", RUBBER, [
        [z - 0.0062, y - 0.0012], [z - 0.004, y - 0.0032], [z + 0.004, y - 0.0032], [z + 0.0062, y - 0.0012],
        [z + 0.0062, y + 0.0012], [z + 0.004, y + 0.0032], [z - 0.004, y + 0.0032], [z - 0.0062, y + 0.0012],
      ], 0.0022, 0.0005, x);
      b.box("reflexMark", kit.silver, 0.0004, 0.0006, 0.0034, x + s * 0.0012, y, z);
      if (s < 0) b.box("reflexMark", kit.silver, 0.0004, 0.0034, 0.0006, x + s * 0.0012, y, z);
      kit.stud("reflexScrew", "up", s * 0.0125, bodyTo - 0.0024, back + 0.0085, 0.0026, true);
      for (const at of [back + 0.0125, front - 0.0085]) {
        kit.bolt("reflexClampBolt", s < 0 ? "left" : "right", s * 0.0203, rail + 0.0018, at, 0.0038, 0.0026);
      }
    }
    kit.stud("reflexWind", "right", side, bodyTo - 0.0052, winZ - 0.0055, 0.003, true);
    // The emitter, in the rear lip of the window — the one part of this sight
    // deliberately standing INTO the picture, because that is where the thing
    // projecting the dot has to be. It costs almost nothing: it sits at the
    // very bottom and well behind the glass.
    b.slab("reflexEmitter", kit.black, [
      [winZ - 0.0165, bodyTo - 0.002], [winZ - 0.0095, bodyTo - 0.002], [winZ - 0.0095, bodyTo + 0.0018], [winZ - 0.0125, bodyTo + 0.0018],
    ], 0.009, 0.0005);
    b.merge("reflex", node);

    // The dot IS the sight — there is nothing else to align, which is the one
    // thing this has over the irons. Smaller than the holo's, because there is
    // no ring around it to give it a scale.
    const dot = b.lit(
      new Part(`${prefix}_reflexDot`, createSphere({ diameter: 0.0028 * REFLEX_K, segments: 6 })),
      node,
    );
    dot.position.set(0, reflexY, winZ);

    // The lens, canted back the way a reflex's is — it is a mirror for the
    // emitter under it, not a window. Fainter than the holo's: this window is
    // twice the area, and a tint that sits politely in a 0.072 bore is a green
    // filter across the whole picture at this size.
    const size = { width: REFLEX_WIN_W, height: REFLEX_WIN_H };
    const glass = pane(
      "reflexGlass",
      createPlane({ ...size, sideOrientation: DOUBLESIDE }),
      node,
      reflexY,
      winZ,
      glassLook("#3af0d6", 0.07),
    );
    // The cant is small enough to stay inside the frame's own depth: any more
    // and the glass corners poke out through the posts.
    glass.rotation.x = -0.12;
    // Its coating, from the front only: the mirror the dot is thrown off.
    const coat = pane("reflexCoat", createPlane(size), node, reflexY, winZ + 0.0008, COAT);
    coat.rotation.set(0.12, Math.PI, 0);

    return new Vector3(0, reflexY, winZ);
  };

  /**
   * The holographic sight: a round window in a housing that is squared off
   * underneath, an Aimpoint Micro's, on a riser and a throw lever, with a lit
   * ring and dot floating in the bore.
   */
  const buildHolo = (node: Joint): Vector3 => {
    foldedIrons(true);
    const k = HOLO_K;
    const r = BORE / 2;
    const rOut = r + WALL;
    const rRim = r + 0.0105 * k;
    // The housing: a tube with a heavier rim at each end. The bore is the sight
    // picture — the rims are sized OUTWARD from it so a wider rim never eats into
    // what you can see.
    const end = 0.0415 * k;
    const lip = 0.0305 * k;
    const rLip = r + 0.0015 * k;
    housing("holoTube", kit.black, [
      [-end, rLip],
      [-end, rRim - 0.0009],
      [-end + 0.0009, rRim],
      [-lip - 0.0008, rRim],
      [-lip + 0.0006, rOut],
      [lip - 0.0006, rOut],
      [lip + 0.0008, rRim],
      [end - 0.0009, rRim],
      [end, rRim - 0.0009],
      [end, rLip],
    ], winY, ROUND_SIDES);
    housing("holoBore", kit.lining, [[end, rLip], [lip, rLip], [lip, r], [-lip, r], [-lip, rLip], [-end, rLip]], winY, ROUND_SIDES);
    kit.groove("holoGroove", winY, winZ - lip + 0.0018, winZ - lip + 0.0026, rOut + 0.0001, HOUSING_SIDES);
    // Its lower half squared off, down to a flat the riser takes. The top of it is
    // a bed the tube lies in, a wall's thickness outside the bore.
    const flat = winY - rOut - 0.0028;
    const bed = Array.from({ length: 11 }, (_, i): ProfilePoint => {
      const a = -1.45 + (i / 10) * 2.9;
      return [Math.sin(a) * (r + WALL * 0.6), winY - Math.cos(a) * (r + WALL * 0.6)];
    });
    kit.section("holoKeel", kit.black, [
      [rOut + 0.0003, winY - 0.0022],
      [rOut + 0.0003, winY - 0.0105],
      [rOut - 0.0045, flat + 0.0028],
      [rOut - 0.0078, flat],
      [-rOut + 0.0078, flat],
      [-rOut + 0.0045, flat + 0.0028],
      [-rOut - 0.0003, winY - 0.0105],
      [-rOut - 0.0003, winY - 0.0022],
      ...bed,
    ], winZ - 0.0148, winZ + 0.0148, 0.0008);
    // The riser: whatever is LEFT between the clamp and that flat, the rise being
    // the constrained number.
    const base = rail + 0.0092;
    kit.clamp("holoClamp", rail, winZ - 0.0255, winZ + 0.0255, 0.0092);
    kit.pedestal("holoRiser", flat, base, winZ - 0.0185, winZ + 0.0185, { head: rOut - 0.0075, waist: 0.0112, foot: 0.0158 });
    kit.lever("holoLever", -1, rail + 0.0022, winZ + 0.0165, -0.034);
    kit.bolt("holoBolt", "right", 0.0203, rail + 0.0018, winZ + 0.0125);
    kit.bolt("holoBolt", "right", 0.0203, rail + 0.0018, winZ - 0.0125);
    // The controls: the brightness dial with the battery under it, big and on the
    // right where the real one is, and the two zeroing caps.
    kit.cap("holoDial", "right", rOut - 0.0004, winY - 0.0015, winZ, { r: 0.0112, h: 0.0088, teeth: 14, foot: 0.24 });
    kit.cap("holoElev", "up", 0, winY + rOut - 0.0004, winZ, { r: 0.0066, h: 0.0098, teeth: 14, foot: 0.4 });
    kit.cap("holoWind", "left", -rOut + 0.0004, winY - 0.0015, winZ, { r: 0.006, h: 0.0052, teeth: 14, foot: 0.4 });
    b.merge("holo", node);

    // Reticle: emissive ring + center dot.
    // Scaled with the bore, so the ring subtends what it always did: a reticle
    // is an angle, and one left at its old size in a smaller window would fill
    // the picture it is supposed to sit in.
    const ring = b.lit(
      new Part(
        `${prefix}_reticleRing`,
        createTorus({ diameter: 0.016 * k, thickness: 0.002 * k, tessellation: 24 }),
      ),
      node,
    );
    ring.rotation.x = Math.PI / 2; // face down the barrel axis
    ring.position.set(0, winY, winZ - 0.003 * k);

    const dot = b.lit(
      new Part(`${prefix}_reticleDot`, createSphere({ diameter: 0.0032 * k, segments: 6 })),
      node,
    );
    dot.position.set(0, winY, winZ - 0.003 * k);

    // Faint holo glass filling the bore, a disc and not a quad: the corners of a
    // square lens would poke through a round housing. In front of it, and seen
    // only from there, the coating the ring is thrown off.
    pane("holoGlass", createDisc({ radius: r, tessellation: ROUND_SIDES, sideOrientation: DOUBLESIDE }), node, winY, winZ + 0.009 * k, glassLook("#35f0ff", 0.12));
    const coat = pane("holoCoat", createDisc({ radius: rLip, tessellation: ROUND_SIDES }), node, winY, winZ + lip, COAT);
    coat.rotation.y = Math.PI;

    return new Vector3(0, winY, winZ);
  };

  /**
   * Three black posts — left, right and bottom — standing in from the edge of
   * a sight picture and stopping `gap` short of the axis, each crossed by fine
   * hashes, merged into one mesh. The green dot and the 3.5x scope both wear it.
   *
   * Every length is a share of `clearR`, the CONE's radius at the reticle's own
   * depth, as the prism's caret is sized, so the posts keep their place against
   * the picture if a cone is ever re-solved; only `line` (a subtense, see
   * `DOT2_LINE`) and `margin` (how far inside the cone a post stops) are
   * lengths. The middle hash is drawn longer so a set reads as a scale rather
   * than a comb.
   *
   * Black rather than lit, and still drawn through `build.lit` so it is unlit,
   * unshaded and un-inked like every other reticle: an emissive black reads as
   * a line ETCHED in the glass, and it does not bloom.
   */
  const postReticle = (
    node: Joint,
    name: string,
    y0: number,
    retZ: number,
    clearR: number,
    o: {
      gap: number;
      line: number;
      hashes: readonly number[];
      margin: number;
      /** A black dot on the axis, by diameter; absent is none. */
      dot?: number;
    },
  ): void => {
    const armIn = clearR * o.gap;
    const armOut = clearR - o.margin;
    const armLen = armOut - armIn;
    const armMid = (armIn + armOut) / 2;
    const t = o.line;
    const mid = Math.floor(o.hashes.length / 2);
    const bars: Part[] = [];
    const bar = (w: number, h: number, x: number, y: number): void => {
      const m = new Part(`${prefix}_${name}`, createBox({ width: w, height: h, depth: t }));
      m.position.set(x, y0 + y, retZ);
      bars.push(m);
    };
    // Directions as (x, y): left, right, down.
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1]] as const) {
      const horizontal = dx !== 0;
      bar(horizontal ? armLen : t, horizontal ? t : armLen, dx * armMid, dy * armMid);
      o.hashes.forEach((at, i) => {
        const r = clearR * at;
        const len = clearR * (i === mid ? 0.09 : 0.055);
        bar(horizontal ? t : len, horizontal ? len : t, dx * r, dy * r);
      });
    }
    if (o.dot) {
      const dot = new Part(`${prefix}_${name}Dot`, createSphere({ diameter: o.dot, segments: 6 }));
      dot.position.set(0, y0, retZ);
      bars.push(dot);
    }
    b.lit(segmentOf(`${prefix}_${name}`, mergeParts(bars)), node, POSTS);
  };

  /**
   * The 2x green dot: a short tapered tube held in two rings on a BLACK RISER,
   * with a single green dot hung near the objective. Built as the prism is —
   * every part sized OUTWARD from its own section's radius so nothing reaches
   * into the cone.
   *
   * The riser is what tells it apart from the prism, which is bolted down as
   * one block: a dot sight is a tube ringed onto a mount, and a riser with a
   * window cut through its waist is that at a glance. Everything else is small
   * — thin lips rather than a hood, caps a few millimetres proud on a collar
   * rather than turrets — because the tube itself is as small as the picture
   * allows, and the bulk is where a 2x stops reading as a dot sight.
   */
  const buildGreenDot = (node: Joint): Vector3 => {
    foldedIrons(false);
    const ocularZ = winZ + DOT2_OCULAR_DZ;
    const seg = (DOT2_OBJECTIVE_DZ - DOT2_OCULAR_DZ) / DOT2_SECTIONS;
    const steps = Array.from({ length: DOT2_SECTIONS }, (_, i) => DOT2_OCULAR_DZ + seg * (i + 1));
    /** What the housing carries over each step of the bore: the wall, on that step's own far rim. */
    const [rEye, rBody, rFront] = steps.map((dz) => dot2Bore(dz) / 2 + DOT2_WALL);
    const mouth = DOT2_OBJECTIVE_DZ + 0.0125;
    const shell: readonly TurnedPoint[] = [
      [-0.0345, rEye + 0.001],
      [-0.0345, rEye + 0.0022],
      [-0.0337, rEye + 0.003],
      [-0.0295, rEye + 0.003],
      [-0.0282, rEye + 0.0006],
      [steps[0] - 0.0012, rEye + 0.0006],
      [steps[0], rBody + 0.0006],
      [steps[1] - 0.0004, rBody + 0.0006],
      [steps[1] + 0.0008, rFront + 0.0002],
      [0.0345, rFront + 0.0002],
      [0.0375, rFront + 0.0025],
      [mouth, rFront + 0.0025],
    ];
    housing("dot2Tube", kit.black, shell, dot2Y, HOUSING_SIDES);
    kit.bore("dot2Bore", dot2Y, winZ, DOT2_OCULAR_DZ, steps, dot2Bore, ROUND_SIDES);
    kit.eyecup("dot2Cup", dot2Y, ocularZ - 0.0045, ocularZ + 0.0055, rEye - 0.0008, rEye + 0.003, dot2Bore(steps[0]) / 2, ROUND_SIDES);
    // The front: a short shade over the glass, and a steel lip on its mouth. The
    // cone is still a few millimetres inside it at its far end, so the picture is
    // the last section's.
    kit.band("dot2ShadeLip", METAL, dot2Y, winZ + mouth - 0.0004, winZ + mouth + 0.0018, rFront, rFront + 0.003, HOUSING_SIDES);
    housing("dot2ShadeBore", kit.lining, [[mouth, rFront], [DOT2_OBJECTIVE_DZ, rFront]], dot2Y, ROUND_SIDES);
    kit.lens("dot2Lens", dot2Y, winZ + DOT2_OBJECTIVE_DZ + 0.0004, rFront, ROUND_SIDES);
    kit.groove("dot2Groove", dot2Y, winZ + 0.0292, winZ + 0.03, rFront + 0.0003, HOUSING_SIDES);

    // The riser: a clamp on the rail, and one black slab from it up to the tube
    // whose top FOLLOWS the taper, so it can never reach into the cone. A window is
    // cut up through its waist, scaled to the height this weapon's rail leaves it,
    // so it stays a waist on the carbine's short rise rather than cutting the riser
    // in two.
    const rearDz = -0.04;
    const frontDz = 0.03;
    const baseTop = rail + 0.0078;
    const topRearDz = rearDz + 0.008;
    const topFrontDz = frontDz - 0.01;
    const yRear = dot2Y - rEye;
    const yFront = dot2Y - rFront;
    const riserBottom = baseTop - 0.001;
    const notchTop = riserBottom + 0.5 * (yFront - riserBottom);
    const notchRear = winZ - 0.02;
    const notchFront = winZ + 0.008;
    kit.clamp("dot2Clamp", rail, winZ + rearDz - 0.002, winZ + frontDz + 0.002, 0.0078);
    b.slab(
      "dot2Riser",
      kit.black,
      [
        [winZ + rearDz, riserBottom],
        [notchRear, riserBottom],
        [notchRear + 0.005, notchTop],
        [notchFront - 0.005, notchTop],
        [notchFront, riserBottom],
        [winZ + frontDz, riserBottom],
        [winZ + topFrontDz, yFront],
        [winZ + topRearDz, yRear],
      ],
      0.022,
      0.0016,
    );
    kit.lever("dot2Lever", -1, rail + 0.0016, winZ + 0.0125, -0.034);
    for (const dz of [rearDz + 0.013, frontDz - 0.012] as const) {
      kit.bolt("dot2Bolt", "right", 0.0203, rail + 0.0014, winZ + dz);
    }
    // Two rings where the riser meets the tube, each split across the middle and
    // drawn together by a screw a side.
    for (const [dz, r] of [[-0.0212, rEye + 0.0007], [0.0225, rFront + 0.0003]] as const) {
      kit.band("dot2Ring", kit.black, dot2Y, winZ + dz - 0.0042, winZ + dz + 0.0042, r - 0.0006, r + 0.0023, HOUSING_SIDES);
      for (const side of [-1, 1] as const) {
        b.box("dot2RingSplit", kit.lining, 0.0008, 0.0007, 0.0078, side * (r + 0.0021), dot2Y - 0.0045, winZ + dz);
        kit.stud("dot2RingScrew", side < 0 ? "left" : "right", side * (r + 0.0021), dot2Y + 0.0005, winZ + dz, 0.0022, true);
      }
    }
    // The caps on the middle section: elevation and windage, and the wider
    // brightness dial opposite — the one part of this sight that gets turned
    // mid-round.
    //
    // **Their height is set by the EYEPIECE, not by the body**: aimed, the eye is
    // `eyeDistance` behind the ocular and sees past the rubber's rim, and anything
    // on the tube subtending more than that rim (0.120 rad at its flats) stands
    // out round the picture as a knob. So each stands 5 mm of the kit's units off
    // the body and tops out at 0.118.
    const cap = { h: 0.0052, foot: 0.3 };
    kit.cap("dot2Elev", "up", 0, dot2Y + rBody, winZ, { ...cap, r: 0.0076, teeth: 16 });
    kit.cap("dot2Wind", "right", rBody, dot2Y, winZ, { ...cap, r: 0.0076, teeth: 16 });
    kit.cap("dot2Illum", "left", -rBody, dot2Y, winZ, { ...cap, r: 0.0104, teeth: 20 });
    b.merge("greenDot", node);

    // Three black posts with fine hashes, stopping well short of the axis: the
    // open centre is what keeps the dot the aim point.
    const retZ = winZ + DOT2_RET_DZ;
    const clearR = DOT2_CONE * DOT2_RET_AT;
    postReticle(node, "dot2Posts", dot2Y, retZ, clearR, {
      gap: DOT2_GAP,
      line: DOT2_LINE,
      hashes: DOT2_HASHES,
      margin: 0.0015,
    });

    // The dot — green, on the axis, alone in the middle of the gap.
    const dot = b.lit(
      new Part(`${prefix}_greenDot`, createSphere({ diameter: DOT2_DOT, segments: 6 })),
      node,
      DOT2_COLOUR,
    );
    dot.position.set(0, dot2Y, retZ);

    // The eye reference is the ocular rim, as on the prism and the scopes.
    return new Vector3(0, dot2Y, ocularZ);
  };

  /**
   * The 2.5x prism, drawn from the Primary Arms SLx 2.5x and the Vortex
   * Spitfire: one round body from a knurled eyepiece to a steel-lipped bell,
   * a collar round its middle carrying the three controls, on ONE integral
   * slant mount, with an etched chevron hung in the objective.
   *
   * The mount is what tells it apart from the scope at a glance, and it is not
   * decoration: a prism carries its glass in a single block and is bolted down
   * as one piece, where a scope is a tube borrowed by rings. Every part stands
   * OUTSIDE the cone at its own far end, so nothing on the body can reach into
   * the picture.
   */
  const buildPrism = (node: Joint): Vector3 => {
    // No front leaf, for the scope's reason: this cone is wider still.
    foldedIrons(false);
    const y = prismY;
    const ocularZ = winZ + PRISM_OCULAR_DZ;
    const objectiveZ = winZ + PRISM_OBJECTIVE_DZ;
    const seg = (PRISM_OBJECTIVE_DZ - PRISM_EYEPIECE_DZ) / PRISM_SECTIONS;
    const wall = 0.004;
    const steps = Array.from({ length: PRISM_SECTIONS }, (_, i) => PRISM_EYEPIECE_DZ + seg * (i + 1));
    const rEye = prismBore(PRISM_EYEPIECE_DZ) / 2 + wall;
    const [rRear, rMid] = steps.map((dz) => prismBore(dz) / 2 + wall);
    const rBell = prismBore(PRISM_OBJECTIVE_DZ) / 2 + 0.0055;

    // The eyepiece: a rubber cup at the back, and the dioptre ring ahead of it, a
    // knurl on a black band, which is what a ring set once with a thumb looks like.
    kit.eyecup("prismCup", y, ocularZ - 0.0035, ocularZ + 0.0018, rEye - 0.0012, rEye + 0.0046, prismBore(PRISM_EYEPIECE_DZ) / 2, ROUND_SIDES);
    b.knurl("prismDioptre", kit.black, 30, rEye + 0.0062, rEye + 0.0044, 0.0018, 0.0108, kit.out("prismDioptreAt", "front", 0, y, ocularZ), rEye - 0.0005);
    // The body, in steps that each just clear the cone at their own far rim, the
    // last a wall thicker so the front reads as a bell. A fine steel line where the
    // eyepiece meets it, and a steel lip on the bell's mouth so the front is a
    // finished edge rather than a cut tube.
    const body: readonly TurnedPoint[] = [
      [PRISM_OCULAR_DZ + 0.0108, rEye],
      [PRISM_EYEPIECE_DZ + 0.0025, rEye],
      [PRISM_EYEPIECE_DZ + 0.0032, rRear],
      [steps[0] - 0.0006, rRear],
      [steps[0] + 0.0006, rMid],
      [steps[1] - 0.0012, rMid],
      [steps[1] + 0.0014, rBell - 0.0008],
      [steps[1] + 0.003, rBell],
      [PRISM_OBJECTIVE_DZ - 0.001, rBell],
    ];
    housing("prismBody", kit.black, body, y, HOUSING_SIDES);
    kit.bore("prismBore", y, winZ, PRISM_OCULAR_DZ, [PRISM_EYEPIECE_DZ, ...steps], prismBore, ROUND_SIDES);
    kit.band("prismEyeTrim", METAL, y, winZ + PRISM_EYEPIECE_DZ, winZ + PRISM_EYEPIECE_DZ + 0.0025, rEye - 0.0005, rEye + 0.0025, HOUSING_SIDES);
    kit.band("prismBellLip", METAL, y, objectiveZ - 0.0012, objectiveZ + 0.0014, rBell - 0.0052, rBell, HOUSING_SIDES, 0.0009);
    kit.lens("prismLens", y, objectiveZ + 0.0002, rBell - 0.0051, ROUND_SIDES);
    kit.groove("prismGroove", y, winZ + steps[1] + 0.0065, winZ + steps[1] + 0.0074, rBell + 0.0001, HOUSING_SIDES);

    // The mount: a SLANT mount, its foot set forward of the body it carries,
    // which is what brings a prism's short eye box back to the eye. A clamp on the
    // rail; a raked riser whose flanks are sunk between two full-width pillars and
    // a saddle, so each side reads as a lightening pocket; and the saddle's top a
    // straight line from one step's underside to another's, so it FOLLOWS the taper
    // — both ends stand a wall outside the cone and both are straight in z, so
    // everything between does too.
    const footRear = winZ - 0.03;
    const footFront = winZ + 0.04;
    const footTop = rail + 0.0072;
    kit.clamp("prismClamp", rail, footRear, footFront, 0.0072);
    const rb = footTop - 0.001;
    const rtRear = winZ - 0.026;
    const rtFront = winZ + 0.012;
    const rtRearY = y - rRear + 0.0005;
    const rtFrontY = y - rMid + 0.0005;
    const rbRear = footRear + 0.006;
    const rbFront = footFront - 0.008;
    const pillar = 0.008;
    /** The saddle's top at `z`. */
    const topAt = (z: number): number =>
      rtRearY + ((rtFrontY - rtRearY) * (z - rtRear)) / (rtFront - rtRear);
    b.slab("prismRiser", kit.black, [[rbRear, rb], [rbFront, rb], [rtFront, rtFrontY], [rtRear, rtRearY]], 0.018, 0.0015);
    b.slab("prismPillar", kit.black, [
      [rbRear, rb],
      [rbRear + pillar, rb],
      [rtRear + pillar, topAt(rtRear + pillar)],
      [rtRear, rtRearY],
    ], 0.03, 0.0015);
    b.slab("prismPillar", kit.black, [
      [rbFront - pillar, rb],
      [rbFront, rb],
      [rtFront, rtFrontY],
      [rtFront - pillar, topAt(rtFront - pillar)],
    ], 0.03, 0.0015);
    b.slab("prismSaddle", kit.black, [
      [rtRear, rtRearY - 0.004],
      [rtFront, rtFrontY - 0.004],
      [rtFront, rtFrontY],
      [rtRear, rtRearY],
    ], 0.03, 0.0012);
    // Two cross-bolts through the clamp, nuts on the left.
    for (const z of [footRear + 0.012, footFront - 0.012] as const) {
      kit.bolt("prismBolt", "right", 0.0203, rail + 0.0014, z, 0.0044, 0.003);
      kit.bolt("prismNut", "left", -0.0203, rail + 0.0014, z, 0.0052, 0.0036);
    }

    // A collar round the middle step, and the controls on it as they are on
    // the real thing: capped, knurled turrets on the crown and the right flank
    // — a prism is zeroed once and left — and on the left the one control used
    // mid-round, the illumination, a wide dial with the battery under it.
    //
    // **Their height is set by the EYEPIECE**, as the green dot's are: aimed,
    // the eye sees past the dioptre ring, and anything on the body subtending
    // more than that ring stands out round the picture as a knob. So the ring
    // is the fattest thing at the back, as a real eyepiece is, and the caps and
    // the dial stop a few millimetres proud of the collar.
    const turretZ = winZ - 0.006;
    const rCollar = rRear + 0.0025;
    kit.band("prismCollar", kit.black, y, turretZ - 0.011, turretZ + 0.011, rRear - 0.0005, rCollar, HOUSING_SIDES);
    kit.cap("prismElev", "up", 0, y + rCollar, turretZ, { r: 0.0066, h: 0.005, teeth: 16, foot: 0.45, crown: METAL });
    kit.cap("prismWind", "right", rCollar, y, turretZ, { r: 0.0066, h: 0.005, teeth: 16, foot: 0.45, crown: METAL });
    kit.cap("prismIllum", "left", -rCollar, y, turretZ, { r: 0.0096, h: 0.0062, teeth: 20, foot: 0.24, crown: METAL });
    b.merge("prism", node);

    // The reticle: a caret and nothing else, two arms merged into one emissive
    // mesh the way the scope's posts are.
    //
    // A caret rather than a cross because the TIP is the aim point, and once
    // the tip is doing the aiming every other mark is something laid over the
    // target: the stadia bars and the drop post this carried were three more
    // red lines across a picture at 2.5x, where a target is small enough that
    // the marks meant to frame it cover it instead. What is left is the one
    // stroke you actually put on a body.
    //
    // Its size is a share of the CONE at the reticle's own depth, not a length:
    // the caret should read the same against the picture if the cone is ever
    // re-solved, and the picture is what the cone is.
    const retZ = objectiveZ - 0.03;
    const clearR = PRISM_CONE * (eyeDistance("prism") + retZ - ocularZ);
    const armLen = clearR * 0.5;
    const bars: Part[] = [];
    for (const side of [-1, 1] as const) {
      // The caret's arms: each hung from the axis so its top end lands ON it,
      // which is what makes the apex the aim point rather than something near
      // it. Babylon's rotation about z takes the bar's own +y to
      // `(-sin, cos)`, so the centre is half a length back down that vector.
      const a = 0.6;
      const arm = new Part(
        `${prefix}_prismRetCaret`,
        createBox({ width: 0.0011, height: armLen, depth: 0.0012 }),
      );
      arm.rotation.z = side * a;
      arm.position.set(
        (side * Math.sin(a) * armLen) / 2,
        prismY - (Math.cos(a) * armLen) / 2,
        retZ,
      );
      bars.push(arm);
    }
    b.lit(segmentOf(`${prefix}_prismReticle`, mergeParts(bars)), node);

    // The eye reference is the ocular rim, exactly as the scope's is: the eye
    // goes behind the glass it looks through, not behind the middle of a body.
    return new Vector3(0, prismY, ocularZ);
  };

  /**
   * The 3.5x scope: a Trijicon ACOG, drawn from the Army's own side-on photograph
   * of one: a slim eyepiece, a flange screwed together round the prism, a body
   * swelling into a bell whose HOOD is cut on a slope, furthest forward over the
   * top of the glass, on a flat carry rail with two thumb nuts.
   *
   * There is no post-process here — the eye genuinely looks down a hollow tube,
   * and what it can see through it is set by the far rim. The reticle's arms are
   * cut to just inside the cone, so they run out to the edge of the visible circle
   * and stop.
   *
   * The housing along the crown from the elevation cap to the hood carries the
   * FIBRE that lights a real one's reticle, and the red line of it is the first
   * thing anybody knows an ACOG by.
   */
  const buildScope = (node: Joint): Vector3 => {
    foldedIrons(false);
    const y = scopeY;
    const ocularZ = winZ + SCOPE_OCULAR_DZ;
    const [rEye, rBack, rBody, rBell] = SCOPE_STEPS.map((dz) => scopeBore(dz) / 2 + SCOPE_WALL);
    const rHood = rBell + SCOPE_HOOD_WALL;
    const body: readonly TurnedPoint[] = [
      [-0.0795, rEye + 0.001],
      [-0.0795, rEye + 0.0032],
      [-0.0787, rEye + 0.0038],
      [-0.0655, rEye + 0.0038],
      [-0.0645, rEye + 0.0026],
      [-0.0605, rEye + 0.0026],
      [-0.0595, rEye + 0.0038],
      [-0.0535, rEye + 0.0038],
      [-0.0485, rBack],
      [-0.0465, rBack],
      [-0.0465, rBack + 0.0048],
      [-0.0455, rBack + 0.0056],
      [-0.0405, rBack + 0.0056],
      [-0.0395, rBack + 0.0048],
      [-0.0395, rBack + 0.0022],
      [-0.0125, rBack + 0.0022],
      [0.0025, rBody + 0.0003],
      [0.0225, rBody + 0.0003],
      [0.0345, rBell + 0.0002],
      [SCOPE_OBJECTIVE_DZ - 0.0035, rBell + 0.0002],
    ];
    housing("scopeBody", kit.black, body, y, HOUSING_SIDES);
    kit.bore("scopeBore", y, winZ, SCOPE_OCULAR_DZ, SCOPE_STEPS, scopeBore, TUBE_SIDES);
    // Nothing reaches further back than the cup: that end is what the near plane is
    // arguing with.
    kit.eyecup("scopeCup", y, ocularZ - 0.009, ocularZ + 0.0008, rEye - 0.0006, rEye + 0.0045, scopeBore(SCOPE_STEPS[0]) / 2, TUBE_SIDES);
    // The hood: its mouth is ONE raked plane, `hoodTop` out over the crown and
    // `hoodFoot` under it. It stands off the objective's OUTER radius, and at its
    // longest the cone is still inside that.
    const hoodTop = 0.026;
    const hoodFoot = 0.005;
    const reachOut = SCOPE_OBJECTIVE_DZ + (hoodTop + hoodFoot) / 2;
    const slope = (hoodTop - hoodFoot) / 2 / rHood;
    housing("scopeHood", kit.black, [
      [SCOPE_OBJECTIVE_DZ - 0.0035, rBell],
      [SCOPE_OBJECTIVE_DZ - 0.0035, rHood - 0.0008],
      [SCOPE_OBJECTIVE_DZ - 0.0027, rHood],
      [reachOut - 0.0006, rHood, slope * rHood],
      [reachOut, rHood - 0.0006, slope * rHood],
      [reachOut, rBell + 0.0001, slope * rBell],
    ], y, TUBE_SIDES);
    housing("scopeHoodBore", kit.lining, [[reachOut, rBell + 0.0001, slope * rBell], [SCOPE_OBJECTIVE_DZ, rBell + 0.0001]], y, TUBE_SIDES);
    kit.lens("scopeLens", y, winZ + SCOPE_OBJECTIVE_DZ + 0.0002, rBell, TUBE_SIDES);
    // The four screws the flange is drawn up by, in lugs of their own.
    for (const a of [0.72, 2.42, -0.72, -2.42]) {
      const [x, v] = [Math.sin(a) * (rBack + 0.0042), y + Math.cos(a) * (rBack + 0.0042)];
      b.turned("scopeLug", kit.black, [[-0.0482, 0], [-0.0482, 0.0036], [-0.0475, 0.0042], [-0.0385, 0.0042], [-0.0375, 0.0034], [-0.036, 0]], 14, x, v, winZ);
      b.turned("scopeLugScrew", METAL, [[-0.0487, 0], [-0.0487, 0.0024], [-0.048, 0.0024]], HEX_SIDES, x, v, winZ);
    }

    // The fibre's housing along the crown: two rails with the red line lying between
    // them, from the elevation cap up to the hood. Its underside follows the body, a
    // little sunk in it.
    const fibre: readonly ProfilePoint[] = [
      [winZ + 0.0125, y + rBody - 0.0008],
      [winZ + 0.0335, y + rBell - 0.0016],
      [winZ + SCOPE_OBJECTIVE_DZ - 0.003, y + rBell - 0.0008],
      [winZ + SCOPE_OBJECTIVE_DZ - 0.003, y + rHood + 0.0002],
      [winZ + SCOPE_OBJECTIVE_DZ - 0.009, y + rHood + 0.0014],
      [winZ + 0.0185, y + rBody + 0.0052],
      [winZ + 0.0125, y + rBody + 0.0018],
    ];
    for (const side of [-1, 1] as const) b.slab("scopeFibreRail", kit.black, fibre, 0.0042, 0.0009, side * 0.0046);
    const lit = fibre.map(([z, v], i): ProfilePoint => (i < 3 ? [z, v] : [z - (i === 3 ? 0.0004 : 0), v - 0.0011]));
    b.slab("scopeFibre", kit.fibre, lit, 0.0056, 0);

    // The mount. The carry rail: a clamp the length of the body, its cross-pins
    // showing on the right and the two thumb nuts that hold it on the left.
    kit.clamp("scopeClamp", rail, winZ - 0.046, winZ + 0.046, 0.0105);
    for (const dz of [-0.026, 0.026] as const) {
      kit.stud("scopePin", "right", 0.0205, rail + 0.0022, winZ + dz, 0.0038);
      const nut = kit.out("scopeNutAt", "left", -0.0205, rail + 0.0022, winZ + dz);
      b.turned("scopeNutNeck", METAL, [[-0.001, 0.0046], [0.0024, 0.0046]], 14, 0, 0, 0, nut);
      b.knurl("scopeNut", kit.black, 22, 0.0092, 0.0084, 0.0022, 0.0078, nut, 0.004);
      b.turned("scopeNutFace", kit.black, [[0.0076, 0.0078], [0.0086, 0.0066], [0.0086, 0.0044], [0.0076, 0.0034], [0.0076, 0]], 18, 0, 0, 0, nut);
    }
    // …and the foot of the scope standing on it: a web with a flange over it that
    // follows the body, and a long slot through where there is the height for one.
    const under = (dz: number): number => y - reach(body, dz) + 0.0009;
    const webTop = [-0.0345, -0.0125, 0.0025, 0.0225, 0.0345, 0.038];
    const web: ProfilePoint[] = [
      [winZ - 0.042, rail + 0.0095],
      [winZ + 0.042, rail + 0.0095],
      ...webTop.map((dz): ProfilePoint => [winZ + dz, under(dz)]).reverse(),
    ];
    const lowest = Math.min(...webTop.map(under));
    const room = lowest - rail - 0.0105;
    const slot: ProfilePoint[] = [
      [winZ - 0.0275, rail + 0.0105 + room * 0.3],
      [winZ - 0.0235, rail + 0.0105 + room * 0.14],
      [winZ + 0.024, rail + 0.0105 + room * 0.14],
      [winZ + 0.028, rail + 0.0105 + room * 0.3],
      [winZ + 0.0245, rail + 0.0105 + room * 0.68],
      [winZ - 0.0225, rail + 0.0105 + room * 0.74],
    ];
    b.slab("scopeWeb", kit.black, web, 0.0175, 0.001, 0, b.frame, room > 0.009 ? [slot] : []);
    const flange = Math.min(0.0036, Math.max(0.0012, room * 0.3));
    b.slab("scopeFlange", kit.black, [
      ...webTop.map((dz): ProfilePoint => [winZ + dz, under(dz)]),
      ...webTop.map((dz): ProfilePoint => [winZ + dz, under(dz) - flange]).reverse(),
    ], 0.0285, 0.0005);

    // Low caps on the crown and the right flank, on bosses swelling out of the body
    // — a combat optic is zeroed and left, and an ACOG's adjusters sit under caps
    // rather than in turrets.
    kit.cap("scopeElev", "up", 0, y + rBody - 0.0012, winZ, { r: 0.0098, h: 0.0096, teeth: 24, foot: 0.4 });
    kit.cap("scopeWind", "right", rBody - 0.0012, y, winZ, { r: 0.0098, h: 0.0096, teeth: 24, foot: 0.4 });
    b.merge("scope", node);

    // The reticle: three fine black posts with hashes, and a very small black
    // dot in the gap where they would meet (`SCOPE_RET_GAP`). The
    // posts run to just inside the CONE at the reticle's own depth, not to the
    // tube wall beside it: the visible circle is the cone's, and a wall this
    // far up the flare is well outside it.
    const retZ = winZ + SCOPE_RET_DZ;
    const clearR = SCOPE_CONE * SCOPE_RET_AT;
    postReticle(node, "scopeReticle", scopeY, retZ, clearR, {
      gap: SCOPE_RET_GAP,
      line: SCOPE_RET_LINE,
      hashes: SCOPE_RET_HASHES,
      margin: 0.0025,
      dot: SCOPE_RET_DOT,
    });

    // The eye reference is the ocular rim — a scope's eye relief is measured
    // to the glass you put your eye behind, not to the middle of the tube.
    return new Vector3(0, scopeY, ocularZ);
  };

  /**
   * The 6x long scope: a matte black tube with silver accents, in two tall
   * separate rings, with a floating dot in a fine crosshair and two holdover
   * ticks under it.
   *
   * Everything structural is `buildScope`'s — a bore that circumscribes its own
   * view cone, an eyepiece and a bell — and what is added is the two things a
   * long-range optic has that a general-purpose one does not: a SUNSHADE past the
   * objective, and turrets tall enough to be turned rather than capped and
   * forgotten. Both are sized OUTWARD from their own section's outer radius, so
   * neither can reach into the picture.
   */
  const buildLongScope = (node: Joint): Vector3 => {
    // The rear leaf only, exactly as the scope and the prism do: at this rise a
    // standing front leaf would be a pillar in the middle of the one sight
    // picture in the game that has no field to spare.
    foldedIrons(false);
    const y = longY;
    const ocularZ = winZ + LONG_OCULAR_DZ;
    const r = LONG_STEPS.map((dz) => longBore(dz) / 2 + LONG_WALL);
    const rEye = r[0];
    const rBell = r[7];
    const shade = LONG_OBJECTIVE_DZ + 0.04;
    // The eyepiece stouter than the tube behind the turrets, a saddle for them, a
    // straight length for the front ring, and one long cone from it to the bell. A
    // bore step may only begin where the housing is already outside it.
    const body: readonly TurnedPoint[] = [
      [-0.1455, rEye + 0.001],
      [-0.1455, rEye + 0.0046],
      [-0.1445, rEye + 0.0055],
      [-0.1185, rEye + 0.0055],
      [-0.1165, rEye + 0.0038],
      [-0.1015, rEye + 0.0038],
      [-0.0985, r[1] - 0.001],
      [-0.0115, r[1] - 0.001],
      [-0.0085, r[2] - 0.0002],
      [0.0325, r[2] - 0.0002],
      [0.0355, r[3] - 0.0022],
      [0.0465, r[3] - 0.0003],
      [0.0695, r[3] - 0.0003],
      [0.1455, r[7] - 0.0022],
      [0.1495, rBell - 0.0002],
      [0.1875, rBell],
      [0.1885, rBell + LONG_BELL_WALL],
      [0.2045, rBell + LONG_BELL_WALL],
      [0.2055, rBell + 0.0006],
      [0.2085, rBell + 0.0006],
      [0.2095, rBell + LONG_BELL_WALL + 0.0004],
      [shade - 0.0008, rBell + LONG_BELL_WALL + 0.0004],
      [shade, rBell + LONG_BELL_WALL - 0.0004],
      [shade, rBell - 0.0005],
    ];
    housing("longBody", kit.black, body, y, HOUSING_SIDES);
    kit.bore("longBore", y, winZ, LONG_OCULAR_DZ, LONG_STEPS, longBore, TUBE_SIDES);
    kit.eyecup("longCup", y, ocularZ - 0.014, ocularZ - 0.0052, rEye - 0.0004, rEye + 0.0042, longBore(LONG_STEPS[0]) / 2, TUBE_SIDES);
    // The magnification ring, and a throw lever on it: the one control on this
    // sight a shooter reaches for with the weapon still shouldered. Both are sized
    // OUTWARD from the eyepiece's own radius: authored at a fixed x the lever can
    // hang THROUGH the tube wall and into the sight picture, a block of metal
    // jutting in from the right.
    b.knurl("longPower", kit.black, 36, rEye + 0.0055, rEye + 0.0046, -0.1145, -0.1035, kit.out("longPowerAt", "front", 0, y, winZ), rEye + 0.003);
    kit.band("longPowerLine", kit.silver, y, winZ - 0.1025, winZ - 0.1012, rEye + 0.003, rEye + 0.0046, HOUSING_SIDES, 0.0003);
    const lever = rEye + 0.005;
    b.slab("longLever", kit.silver, [
      [winZ - 0.1138, y + 0.0008], [winZ - 0.1042, y + 0.0008], [winZ - 0.1052, y + 0.0072], [winZ - 0.1128, y + 0.0072],
    ], 0.0075, 0.0012, lever + 0.003);
    // The silver band behind the bell's lip — the accent that reads first — and
    // the sunshade screwed in ahead of it. The shade is the one part of this sight
    // that is not about what the shooter sees through it, it is about what the sun
    // does to the glass, and it is the cue that reads at a glance as an optic set up
    // for one shot at long range.
    kit.band("longBand", kit.silver, y, winZ + 0.1905, winZ + 0.194, rBell, rBell + 0.002, HOUSING_SIDES, 0.0005);
    housing("longShadeBore", kit.lining, [[shade, rBell - 0.0005], [LONG_OBJECTIVE_DZ, rBell - 0.0005]], y, TUBE_SIDES);
    kit.lens("longLens", y, winZ + LONG_OBJECTIVE_DZ + 0.0002, rBell - 0.0004, TUBE_SIDES);
    kit.groove("longGroove", y, winZ + 0.1495, winZ + 0.1505, rBell - 0.0001, HOUSING_SIDES);

    // Two separate rings, each split across the middle, its cap drawn down by two
    // screws a side, on a waisted tower and a clamp of its own.
    for (const dz of [-0.045, 0.058] as const) {
      const z = winZ + dz;
      const rTube = reach(body, dz);
      const rRing = rTube + 0.0036;
      kit.band("longRing", kit.black, y, z - 0.0075, z + 0.0075, rTube - 0.0006, rRing, HOUSING_SIDES, 0.0008);
      kit.clamp("longClamp", rail, z - 0.0125, z + 0.0125, 0.0088);
      kit.cradle("longTower", y, rRing - 0.0006, rail + 0.0088, z - 0.0066, z + 0.0066, { spread: 0.72, waist: 0.0112, foot: 0.0165 });
      for (const side of [-1, 1] as const) {
        b.box("longRingLug", kit.black, 0.0062, 0.0086, 0.0142, side * (rRing + 0.0014), y, z);
        b.box("longRingSplit", kit.lining, 0.0066, 0.0008, 0.0146, side * (rRing + 0.0014), y, z);
        for (const dv of [-0.0038, 0.0038]) kit.bolt("longRingScrew", "up", side * (rRing + 0.0017), y + 0.0043, z + dv, 0.0021, 0.0014, kit.silver);
      }
      kit.bolt("longNut", "left", -0.0203, rail + 0.0016, z, 0.0052, 0.0038);
      kit.bolt("longClampBolt", "right", 0.0203, rail + 0.0016, z, 0.004, 0.0024);
    }

    // Exposed target turrets — tall, slim and silver-capped, which is the one
    // place this differs from the scope in KIND rather than in size. A capped
    // turret is a sight zeroed once and left; these are the marks a shooter
    // dials a drop into between shots, which is exactly the tempo the weapon
    // this was drawn for is fired at. So the drum is knurled over a smooth skirt
    // with the scale cut round it.
    const turretZ = winZ + 0.012;
    const rTurret = r[2] - 0.0002;
    const drum = (name: string, way: "up" | "right", x: number, v: number): void => {
      const at = kit.out(`${name}At`, way, x, v, turretZ);
      b.turned(`${name}Skirt`, kit.black, [[-0.002, 0.0142], [0.002, 0.0142], [0.0026, 0.013], [0.0062, 0.0124], [0.0062, 0.0118]], 24, 0, 0, 0, at);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const tick = b.pivot(`${name}Tick`, 0, 0, 0, 0, at);
        tick.rotation.z = a;
        b.box(`${name}Tick`, kit.silver, 0.0006, 0.0004, i % 4 === 0 ? 0.0028 : 0.0016, 0, 0.0128, i % 4 === 0 ? 0.0044 : 0.0038, tick);
      }
      b.knurl(`${name}Drum`, kit.black, 26, 0.0126, 0.0117, 0.0062, 0.0152, at);
      b.turned(`${name}Cap`, kit.silver, [[0.0152, 0.0112], [0.0182, 0.0112], [0.019, 0.0102], [0.019, 0]], 24, 0, 0, 0, at);
      b.turned(`${name}Socket`, kit.lining, [[0.0192, 0.0032], [0.0192, 0]], HEX_SIDES, 0, 0, 0, at);
    };
    drum("longElev", "up", 0, y + rTurret - 0.0006);
    drum("longWind", "right", rTurret - 0.0006, y);
    // The parallax knob opposite, broad and low.
    kit.cap("longFocus", "left", -rTurret + 0.0006, y, turretZ, { r: 0.0138, h: 0.0122, teeth: 24, foot: 0.3, crown: kit.silver, slot: false });
    b.merge("longScope", node);

    // The reticle: a fine full crosshair, a floating centre dot, and two
    // holdover ticks under it.
    //
    // It is the prism's argument answered in the other direction. There, marks
    // meant to frame a target COVER it, because at 2.5x a body across the
    // square is a few pixels; here a body at 300 m subtends what one at 50 m
    // does through the irons, so there is room around it for the marks to mean
    // something — which is a claim about the reticle's WEIGHT and not only
    // about its shape, and `LONG_RET_ARM` is where that is priced.
    const retZ = winZ + LONG_RET_DZ;
    const clearR = LONG_CONE * LONG_RET_AT;
    const armIn = clearR * 0.12;
    const armOut = clearR * 0.91;
    const armLen = armOut - armIn;
    const armMid = (armIn + armOut) / 2;
    const bars: Part[] = [];
    for (const side of [-1, 1] as const) {
      const v = new Part(
        `${prefix}_longRetV`,
        createBox({ width: LONG_RET_ARM, height: armLen, depth: LONG_RET_ARM }),
      );
      v.position.set(0, longY + side * armMid, retZ);
      bars.push(v);
      const h = new Part(
        `${prefix}_longRetH`,
        createBox({ width: armLen, height: LONG_RET_ARM, depth: LONG_RET_ARM }),
      );
      h.position.set(side * armMid, longY, retZ);
      bars.push(h);
    }
    // The holdovers, on the lower arm only — a drop is one direction. Spaced as
    // a fraction of the CONE rather than as a length, exactly as the prism's
    // caret is sized, so they keep their place against the picture if the cone
    // is ever re-solved.
    for (let i = 1; i <= 2; i++) {
      const tick = new Part(
        `${prefix}_longRetTick`,
        createBox({ width: clearR * 0.13, height: LONG_RET_ARM, depth: LONG_RET_ARM }),
      );
      tick.position.set(0, longY - clearR * 0.3 * i, retZ);
      bars.push(tick);
    }
    const centre = new Part(`${prefix}_longRetDot`, createSphere({ diameter: LONG_RET_DOT, segments: 6 }));
    centre.position.set(0, longY, retZ);
    bars.push(centre);
    b.lit(segmentOf(`${prefix}_longReticle`, mergeParts(bars)), node);

    // The ocular rim, as on the scope: a sight's eye relief is measured to the
    // glass the eye goes behind.
    return new Vector3(0, longY, ocularZ);
  };

  const BUILDERS: Record<SightId, (node: Joint) => Vector3> = {
    reflex: buildReflex,
    iron: buildIron,
    holo: buildHolo,
    greenDot: buildGreenDot,
    prism: buildPrism,
    scope: buildScope,
    longScope: buildLongScope,
  };

  const sights = {} as Record<SightId, SightAssembly>;
  const meshes: ViewSegment[] = [];
  for (const id of SIGHT_IDS) {
    const node = b.joint(`${prefix}_sight_${id}`, b.root);
    const centre = BUILDERS[id](node);
    const sightCenter = b.joint(`${prefix}_${id}_sightCenter`, node);
    sightCenter.position.copyFrom(centre);
    // The builder has already hung its merged colour groups and its reticle
    // from `node`, so the joint itself is the list — no bookkeeping to keep in
    // step with it.
    const own = b.meshesOn(node);
    meshes.push(...own);
    sights[id] = { root: node, sightCenter, meshes: own };
  }
  return { sights, meshes };
}
