/**
 * weaponKit.ts — The shared vocabulary every weapon model is built in: the
 * colour groups, the primitive helpers, the merge, and the shape of what a
 * builder returns.
 * Owns: the build accumulator (`weaponBuild`) and the `WeaponParts` contract.
 * Owns no geometry of its own — `RifleModel`, `CarbineModel`, `SmgModel`,
 * `LmgModel`, `DmrModel`, `SniperModel` and `PistolModel` are the builders,
 * and `optics.ts`
 * is the seventh.
 *
 * **It builds `Part`s, and `merge` is where they become SEGMENTS.** Every
 * helper makes a `Part` (`world/parts.ts`) on a `src/geometry/` buffer —
 * `createBox`, `createCylinder`, `facet`'s lofts and slabs — and hangs it from
 * a `PartNode`: the build's `frame`, which stands in for the weapon's live
 * root, or a raking `pivot` under it. Nothing is drawn until `merge` makes one
 * buffer per colour group a `ViewSegment` (`viewTree.ts`'s `toSegment` and
 * `segmentOf`: what `drawnMesh` was handed, with no Babylon mesh made of it —
 * our renderer draws every opaque part of the weapon, `BABYLON_EXIT.md`
 * X4.3c) and hangs it from the LIVE JOINT it was given (the root, the
 * magazine, the bolt, a sight) in the viewmodel's `ViewTree` (X4.3b: the
 * weapon's posable parts are joints, not nodes). So the pivots are build-time
 * frames that are never segments and never joints, and there is nothing to
 * dispose once the build is done. A reticle or a bead is drawn on its own,
 * and `lit` is where it becomes a segment; an optic's glass, which wears a
 * blended material of its own (drawn by our renderer too since X4.3d, after
 * the opaque parts), is made a segment in `optics.ts` and hung with `hang`.
 *
 * Invariants:
 * - A builder assembles at the ORIGIN with its root at identity and merges
 *   before anything is moved. `mergeParts` bakes world matrices, as
 *   `MergeMeshes` did, so a merge under a transformed root bakes that
 *   transform in twice — which is also why the `frame` that stands in for the
 *   root during the build is a `PartNode` at identity and never moves. Same
 *   rule, same reason, as `BuildingKit` and `mergeByMaterial`
 *   (`world/merge.ts`).
 * - Nothing may be scaled non-uniformly. `mergeParts` carries normals across
 *   without re-normalising them, as `VertexData.transform` did, and
 *   `renderOutline` extrudes each vertex along its own normal, so a squashed
 *   part grows an ink shell that is fat on the squashed axis. Round shells are
 *   faceted slab rings (`shell`) for exactly that reason.
 * - A colour absent from `SECTIONS` is silently never merged: anything handed
 *   to `collect` has to appear there, or have been named by `paint` first.
 *   `paint` is for what is no weapon's colour — an optic's housing, a rifle's
 *   black magazine and bipod — and a painted group is never a finish part, so no
 *   finish can reach it.
 * - A colour group is also the unit a FINISH repaints, so `merge` records
 *   which group each merged mesh came from and `takeFinish` hands the list
 *   back at the seam between the weapon and its optics. What `collect`
 *   paints here IS the standard finish — see `finishes.ts`, whose
 *   `standard` entry is these same four constants and must stay them.
 * - Emissive parts go through `lit`, never `collect` — merged into a colour
 *   group they would take that group's cel material, and an outline shell
 *   around a glowing dot is a black smudge where the aim point should be.
 *
 * The landmarks a builder returns are POSITIONS, not joints, because every
 * weapon is built at once and only one is enabled: the muzzle flash and the
 * ejection port have to hang off something that survives a loadout change, so
 * `ViewModel` owns those joints and moves them to whichever weapon is fitted.
 */
import type { Hold } from "./hand";
import { Vector3 } from "../math";
import { CONFIG } from "../config";
import { createBox, createCylinder } from "../geometry/primitives";
import type { CelMaterialFactory, SpecSpec } from "../shaders/CelShader";
import { extrude, knurled, lathe, loft, type ProfilePoint, type Ring, type TurnedPoint } from "./facet";
import {
  bakePartTransform,
  detachPart,
  mergeParts,
  Part,
  PartNode,
} from "../world/parts";
import type { SurfaceKind } from "../world/surfaceKinds";
import type { Joint } from "./rigJoints";
import type { SightId } from "./sights";
import { segmentOf, toSegment, ViewSegment, type ViewTree } from "./viewTree";

export const BODY = "#2b2b33"; // aluminium upper receiver, barrel, hinge block
export const POLYMER = "#1d232c"; // lower receiver, grip, magazine, handguard, stock
export const METAL = "#454e5e"; // rails, sights, charging handle, small fittings
export const RUBBER = "#15181d"; // the contact surfaces: butt pad, grip cap, foregrip
/**
 * Cartridge brass — the LMG's exposed belt, and nothing else in the kit. Every
 * other weapon keeps its ammunition out of the open, so this group is empty there
 * and `merge` simply skips it.
 *
 * A colour of its own rather than METAL, because it is the one part of a weapon
 * that is not part of the weapon: brass has to read as loose rounds hanging off
 * the gun, and merged into the fittings group it would be steel-coloured and
 * steel-glossy along with the rails.
 */
export const BRASS = "#a8823a";
/**
 * What stays black whatever the rest of the weapon is finished in: a magazine, a
 * folded bipod. NOT a colour group — a builder that uses it paints it first
 * (`WeaponBuild.paint`), which is what keeps every finish off it.
 */
export const KIT_BLACK = "#181a1e";
const RETICLE = "#ff3b30";

/**
 * A colour group, by name — one merged mesh per weapon, and the unit a
 * FINISH repaints in. `entities/finishes.ts` is the table of those repaints
 * and the only thing that reads this type.
 */
export type FinishGroup = "body" | "polymer" | "metal" | "rubber" | "brass";

/**
 * Colour groups, merged into one mesh each. Order fixes the merged names, and
 * a colour absent from this list is silently never merged.
 */
const SECTIONS: ReadonlyArray<readonly [FinishGroup, string]> = [
  ["body", BODY],
  ["polymer", POLYMER],
  ["metal", METAL],
  ["rubber", RUBBER],
  ["brass", BRASS],
];

/** What each group is made of, whatever a finish paints it. An optic's own colours say it themselves (`paint`). */
const GROUP_SURFACE: Record<FinishGroup, SurfaceKind> = {
  body: "gunmetal",
  polymer: "polymer",
  metal: "gunmetal",
  rubber: "none",
  brass: "none",
};

/**
 * One merged colour group, and which group it is — everything a finish needs
 * to repaint a built weapon without knowing anything about how it was built.
 *
 * The pair exists because the merge is the ONLY place the two facts are ever
 * in the same scope: after it, a colour group is an anonymous segment whose
 * material happens to hold the colour it was assembled under. Recovering the
 * group from the merged segment's NAME would work today and is exactly the
 * kind of thing that stops working the first time a suffix is renamed.
 * `mesh` keeps the name it had while the group was a Babylon mesh: it is a
 * `ViewSegment` our renderer draws (`BABYLON_EXIT.md` X4.3c).
 */
export interface FinishPart {
  mesh: ViewSegment;
  group: FinishGroup;
}

/** Facets around a round shell. 14 reads round at arm's length and stays cheap. */
export const FACETS = 14;

/**
 * One fittable optic: everything it adds to the weapon, under a joint that is
 * switched off while a different sight is fitted.
 */
export interface SightAssembly {
  root: Joint;
  /**
   * The optic's eye reference — the rear aperture, the holo window, the
   * scope's ocular. ADS puts THIS point on the camera axis, so it is what
   * makes the reticle the point of impact.
   */
  sightCenter: Joint;
  /** Its surfaces: segments, an optic's glass among them (`role` "glass"). */
  meshes: ViewSegment[];
}

/**
 * What sights a weapon carries, and it is a SHAPE rather than a convention.
 *
 * `fitted` is a rail: one assembly per optic, exactly one of them enabled, and
 * which one is the kit screen's choice. `fixed` is a weapon whose glass is not
 * a choice at all — the sidearm wears the notch and blade machined into its own
 * slide and there is no rail to bolt anything else to.
 *
 * A union rather than a `Record` with two of the keys left dark, because the
 * second shape is what makes asking a pistol for a 3.5x scope impossible to
 * spell. The eye reference is still one number per sight and still lives on the
 * assembly, so `ViewModel.applyFit` derives the aimed pose the same way for
 * both — see `wornSight`, which is the only place the two are told apart.
 */
export type WeaponSights =
  | { kind: "fitted"; assemblies: Record<SightId, SightAssembly> }
  | {
      kind: "fixed";
      sight: SightId;
      assembly: SightAssembly;
      /**
       * How far the eye is held behind THIS weapon's own sight, aimed (m), when
       * it is not the table's figure for `sight`. A sight bolted to a rail is
       * held at the table's eye relief because its size is drawn against it; a
       * sight machined into a slide is held wherever the arms put it, which on
       * a pistol is at arm's length — and the iron table's figure is a rifle's
       * cheek weld.
       */
      eyeRelief?: number;
    };

/**
 * The optic actually in front of the eye on this weapon, given what the kit has
 * fitted — the fitted one on a rail, and the weapon's own on a fixed sight,
 * whatever the kit says.
 *
 * The returned `id` is not decoration: it is what the aimed FOV, the look
 * rates and the zoom compensation are all resolved from, so the camera and the
 * viewmodel have to agree on it. `ViewModel.carriedSight` is how the rest of
 * the game reads the answer.
 */
export function wornSight(
  sights: WeaponSights,
  fitted: SightId,
): { id: SightId; assembly: SightAssembly } {
  return sights.kind === "fixed"
    ? { id: sights.sight, assembly: sights.assembly }
    : { id: fitted, assembly: sights.assemblies[fitted] };
}

/**
 * The axis a magazine raked by `rake` leaves its well along, weapon-local and
 * unit length — what a builder hands back as `WeaponParts.magDrop`.
 *
 * A pivot's positive `rotX` sends everything BELOW it backwards (the rule every
 * raked grip and magwell in the kit is built on), so the line down a raked
 * magazine's own body is down and back by that same angle. Sliding it out
 * straight down instead shears it through the front wall of the well it is
 * leaving, which at a pistol's grip rake is the whole magazine's width.
 */
export function magDropAxis(rake: number): Vector3 {
  return new Vector3(0, -Math.cos(rake), -Math.sin(rake));
}

/**
 * A loft section stated by where its FRONT and BACK faces are rather than by
 * a centre and a depth — which is how a grip is drawn: a finger groove moves
 * the front face and nothing else, and a palm swell the back. `front` is the
 * larger z. `k` is the corner cut, as on any `Ring`.
 */
export function spanRing(y: number, w: number, front: number, back: number, k = 0.4): Ring {
  return { y, w, d: front - back, z: (front + back) / 2, k };
}

/** What one hand is closed on, and where its elbow trails, in weapon-local units. */
export interface GripSpec {
  elbow: Vector3;
  /** What the hand is CLOSED on, its radius in weapon units with the rest. */
  hold: Hold;
}

/**
 * The firing hand on a pistol grip hung from a pivot at (0, `y`, `z`) and raked
 * by `rake`: the fold of the thumb against the back of it, the fingers round
 * the front, and about as high as puts the first of them on a trigger at
 * `trigger`. The hand is raked less than the grip is, as a wrist is. The fit
 * (`npm run hands`) finds the rest off the grip itself.
 */
export function onPistolGrip(y: number, z: number, rake: number, trigger: Vector3, thumb: Hold["thumb"] = "wrap"): Hold {
  const grip = magDropAxis(rake);
  const hand = magDropAxis(rake * 0.4);
  // From the middle of the palm up to the first finger, in weapon units; and
  // no higher than leaves the hand under the receiver.
  const up = 0.045;
  const down = Math.max(0.047, ((trigger.y - y) * hand.y + (trigger.z - z) * hand.z + up) / Vector3.Dot(grip, hand));
  return {
    at: [0, y + grip.y * down, z + grip.z * down],
    along: [0, hand.y, hand.z],
    fingers: [0, 0, 1],
    radius: 0.036,
    right: true,
    seat: "web",
    slide: 0.024,
    thumb,
  };
}

/**
 * The other hand under a handguard whose middle is at (0, `y`, `z`). It points
 * more along the gun than across it, as an arm reaching forward has it, so the
 * guard lies in the web between the thumb and the first finger: the thumb runs
 * ahead along the near side and the fingers come up the far one. Laid square
 * across, the player looks down into an open hand, its palm to them and its
 * thumb stood up on its own, which reads as the back of a right one.
 */
export function underHandguard(y: number, z: number, radius = 0.044): Hold {
  return {
    at: [0, y, z],
    along: [0.82, 0.13, -0.56],
    fingers: [0.52, 0.24, 0.82],
    radius,
    right: false,
    seat: "web",
    thumb: "forward",
    thumbAlong: [-0.05, 0.36, 0.92],
  };
}

/** The other hand on a foregrip hung from a pivot at (0, `y`, `z`) and raked by `rake`, `down` its middle as above. */
export function onForegrip(y: number, z: number, rake: number, down = 0.066): Hold {
  const axis = magDropAxis(rake);
  return {
    at: [0, y + axis.y * down, z + axis.z * down],
    along: [0, axis.y, axis.z],
    fingers: [0, 0, 1],
    radius: 0.024,
    right: false,
    seat: "web",
    slide: 0.024,
    turn: [0.05, 0.45],
  };
}

/**
 * HOW a weapon is held while its magazine is changed — the pose the reload
 * works it in, which `CONFIG.viewmodel.reload.styles` states per id.
 *
 * It is a property of the weapon's LAYOUT rather than of its calibre, which is
 * why a model declares it: a bullpup's well is behind the firing hand, so the
 * weapon has to be turned the other way to bring it into view; a pistol's is
 * the bottom of its grip; a belt-fed box hangs off the left flank and weighs
 * what three magazines do.
 */
export type ReloadStyleId = "rifle" | "bullpup" | "pistol" | "bolt" | "belt";

/**
 * What a reload that ran the weapon DRY has to do to its action once the fresh
 * magazine is home — the last beat of the gesture, and the one a tactical
 * reload (a round still chambered) skips. Every position is weapon-local and
 * is the model's, because where a catch or a handle is is geometry.
 *
 * - `catch`: the flat of the support hand strikes a bolt catch on the left
 *   flank and the carrier slams home. `hand` is the catch itself, where the
 *   palm lands, and `strike` the travel that delivers it, so the hand stands
 *   off by that much and is driven in along it.
 * - `handle`: a charging handle is hooked with a finger, yanked back along
 *   `pull` and let go. `hand` is the front of the knob, where the finger lies.
 *   `arm` says WHICH hand, because a handle on the right flank is the firing
 *   hand's.
 * - `bolt`: the firing hand works the weapon's own bolt (`WeaponParts.bolt`),
 *   open at the start of the reload and shut at the end of it.
 * - `slide`: the slide (`WeaponParts.slide`) is locked back from the last
 *   round and goes forward off the slide stop. `travel` is how far back it is
 *   held, in model units along -z.
 */
export type ReloadAction =
  | { kind: "catch"; hand: Vector3; strike: Vector3 }
  | { kind: "handle"; arm: "support" | "trigger"; hand: Vector3; pull: Vector3 }
  | { kind: "bolt" }
  | { kind: "slide"; travel: number };

/**
 * Which of those a weapon has, or `none` — what the SOUND of a reload needs to
 * know about the weapon, without the geometry it has no use for.
 */
export type ReloadActionKind = ReloadAction["kind"] | "none";

/** How a weapon is reloaded: the pose it is held in and the action it closes. */
export interface ReloadSpec {
  style: ReloadStyleId;
  /** Absent on a weapon whose dry reload does nothing to the action. */
  action?: ReloadAction;
}

/** Handles into a built weapon: the pose root plus alignment landmarks. */
export interface WeaponParts {
  /** The whole weapon, at identity. Enabled only while this one is carried. */
  root: Joint;
  /** Barrel tip, weapon-local — tracer and muzzle-flash origin. */
  muzzle: Vector3;
  /** Ejection port, weapon-local — where the brass leaves. */
  ejectPort: Vector3;
  /** The trigger hand, whose `hand` a reload turns the whole weapon about, and the support hand on the handguard. */
  grip: GripSpec & { hand: Vector3 };
  support: GripSpec;
  /** The middle of the trigger's face, weapon-local: where the firing finger's pad lies. Absent on a thing with none. */
  trigger?: Vector3;
  /**
   * The magazine, under a joint of its own so a reload can pull it OUT — the
   * one part of a weapon that is not welded to the rest of it. Merged by a
   * second `merge` call, exactly as an optic is, and for the same reason:
   * anything that has to move independently cannot be inside the weapon's own
   * colour groups.
   *
   * The joint sits at identity, so the merged geometry is where it was built
   * and `position`/`rotation` are pure offsets from seated. `ViewModel` is the
   * only thing that may write them, and it always leaves the magazine seated
   * when no reload is in flight.
   *
   * Optional because a weapon may have nothing to drop — every one in the kit
   * does today, the belt-fed one included, but a fixed-magazine weapon would
   * simply not set it and reload with the weapon pose alone.
   */
  magazine?: Joint;
  /**
   * The direction a dropped magazine leaves along, weapon-local and unit
   * length. Defaults to straight down, which is right for anything standing
   * vertically in its well; a raked magazine (and a pistol's, which is up
   * inside a raked grip) has to leave along its OWN axis or it shears through
   * the well it is sliding out of.
   */
  magDrop?: Vector3;
  /**
   * The loaded ROUND on a weapon that is loaded through the muzzle, under a
   * joint of its own so the load gesture can take it out and put a fresh one
   * back — the launcher's warhead, and the second part of a weapon that is
   * not welded to the rest of it.
   *
   * It is the magazine's twin and deliberately not the magazine itself: a
   * magazine is pulled DOWN out of a well and thrown away, and this goes
   * BACK out of a bore and comes home along it, so the two share the split
   * (a `merge` call of their own, `ViewModel` the only writer, seated
   * whenever nothing is in flight) and nothing else. A weapon may have
   * either, and no weapon in the kit has both.
   *
   * Optional for the reason `magazine` is: a weapon that sets neither simply
   * has nothing that comes out, which is what the mine does.
   */
  warhead?: Joint;
  /**
   * The BOLT, on a weapon whose action is worked by hand — under a joint of its
   * own so the cycle can lift it, draw it, push it home and turn it down.
   *
   * The third of these joints and the only one that never leaves the weapon: a
   * magazine is thrown away and a warhead flies off, and this travels a
   * centimetre and comes back. So it is the one whose REST state is the only
   * state anything but `ViewModel` may see, and the one that is not exclusive
   * with the other two — a bolt gun has a magazine as well.
   *
   * **Its geometry must be built about the BORE**, because the cycle rotates
   * this joint about its own z to lift the handle, and `ViewModel` zeroes its
   * transform to put the part home. So the joint's ORIGIN must be on the bore:
   * a weapon whose bore is not on y = 0 builds the parts on the axis and hangs
   * this joint from a fixed parent at the bore's height (`SniperModel`'s
   * `boltSeat`), since an offset written on the joint itself would be wiped.
   * That is not a constraint the animation imposes on the model, it is
   * how a bolt actually is: the bolt is in line with the barrel, and a model
   * that puts the raceway somewhere else is wrong before it is animated.
   *
   * Optional for the reason the other two are, and today exactly one weapon
   * sets it. A weapon that declares `boltCycle` without one still plays the
   * gesture — the pose, the aim break and the two impulses are the weapon's
   * and not the part's — it simply has nothing visible sliding in it.
   */
  bolt?: Joint;
  /** The knob a hand takes it by, weapon-local, the bolt shut and turned down. */
  boltKnob?: Vector3;
  /**
   * The SLIDE, on a weapon whose top half recoils as one piece — under a joint
   * of its own so a reload that ran it dry can show it locked back and drop
   * it home. The fourth of these joints, and the bolt's rule holds for it: it
   * never leaves the weapon, its rest is the only state anything but
   * `ViewModel` may see, and it sits at identity so `position.z` is a pure
   * offset from battery. Whatever is machined INTO the slide — a pistol's
   * notch and blade — hangs off it and travels with it, which is what a slide
   * is.
   */
  slide?: Joint;
  /**
   * The MUZZLE DEVICE, on a weapon whose barrel runs on into a magnified optic's
   * cone: under a joint of its own, at identity, so `ViewModel` can put it away
   * while the eye is settled behind the glass. A scope is focused a long way past
   * its own muzzle and never shows it; drawn, it is a block standing at the foot
   * of the picture. Nothing outside the tube can see it go, the sight's own body
   * being in the way. Absent on every weapon whose rises already clear it.
   */
  muzzleDevice?: Joint;
  /**
   * How this weapon is reloaded. Absent is a rifle's: held in the `rifle`
   * pose, with nothing done to the action — which is right for nothing in the
   * kit today and is the safe default for a weapon that has not said.
   */
  reload?: ReloadSpec;
  /** A rail's worth of optics, or the one sight this weapon was born with. */
  sights: WeaponSights;
  /**
   * The weapon's own colour groups, magazine included and optics excluded —
   * what a FINISH repaints. `WeaponBuild.takeFinish` is where it comes from
   * and says which side of the seam each part falls.
   */
  finish: FinishPart[];
  /** Every visible surface, every optic's included, the optics' glasses among them. */
  meshes: ViewSegment[];
}

/**
 * What a weapon model builder is: geometry at the origin, landmarks out. Its
 * root is a joint in `view`, hung from `parent` (the viewmodel's per-weapon
 * joint, or null for a weapon built alone, as `kit:hash` builds one).
 */
export type WeaponBuilder = (
  mats: CelMaterialFactory,
  prefix: string,
  view: ViewTree,
  parent: Joint | null,
) => WeaponParts;

/**
 * The primitive helpers a weapon model is written in, bound to one material
 * factory, name prefix and root.
 *
 * `collect` gathers into the CURRENT colour-group map, which `merge` swaps out
 * — the weapon is merged before any optic is built, so a sight's parts can
 * never end up inside the weapon's colour groups.
 */
export class WeaponBuild {
  private target = new Map<string, Part[]>();
  /**
   * The ROOT, as the build sees it: a `PartNode` at identity that every part
   * and pivot hangs from by default, standing where `root` stands while the
   * weapon is assembled — at identity, and unmoved until the builder has
   * returned (see the header). The parts were once hung from `root` itself;
   * a merge under this is the same arithmetic, and nothing built here is
   * drawn but the segments `merge` and `lit` make and an optic's glass.
   *
   * A builder passes it where it names the root as a PART's parent, and
   * passes `root` where it hangs a LIVE joint (a magazine, a sight) from the
   * weapon.
   */
  readonly frame: PartNode;
  /** Merged colour groups since the last `takeFinish()` — see there. */
  private finish: FinishPart[] = [];
  /**
   * Colours outside `SECTIONS`, by hex, with the group name `merge` gives
   * them and the gloss they take, if any — see `paint`.
   */
  private readonly paints = new Map<string, { name: string; spec: SpecSpec | null; surface: SurfaceKind }>();

  constructor(
    private readonly mats: CelMaterialFactory,
    private readonly prefix: string,
    /** The viewmodel's tree: every mesh made here is hung in it, and every live part is a joint of it. */
    readonly view: ViewTree,
    readonly root: Joint,
  ) {
    this.frame = new PartNode(root.name);
  }

  /** A live part of the weapon — a joint where a `TransformNode` was made — hung from `parent`. */
  joint(name: string, parent: Joint): Joint {
    return this.view.joint(name, parent);
  }

  /** A segment made outside the helpers (an optic's glass, a material of its own), hung from `parent`. */
  hang(segment: ViewSegment, parent: Joint): void {
    this.view.hang(segment, parent);
  }

  /** The surfaces hung under `j`, as `getChildMeshes` walked them (`ViewTree.meshesOn`). */
  meshesOn(j: Joint, deep = false): ViewSegment[] {
    return this.view.meshesOn(j, deep);
  }

  private collect(color: string, p: Part): Part {
    // The small metal parts are a weapon's only glossy surface — a hard moon
    // glint on the rails/fittings sells them as steel against the matte
    // receiver and polymer.
    const spec = color === METAL ? CONFIG.graphics.spec.rifle : this.paints.get(color)?.spec;
    p.material = spec ? this.mats.getGlossy(color, spec) : this.mats.get(color);
    const g = this.target.get(color);
    if (g) g.push(p);
    else this.target.set(color, [p]);
    return p;
  }

  /**
   * Names a colour outside `SECTIONS` so `merge` will merge it, and returns the
   * colour so a builder can hold it as a constant. What it is FOR is what no
   * finish may repaint: the optics, each in a housing colour of its own so the
   * kit's glass is not five tubes in the rifle's black, and what is black on a
   * rifle of any colour (`KIT_BLACK`).
   *
   * A painted group is merged into one mesh per colour like any other, but it
   * is NOT a `FinishPart` — an optic is never repainted by a finish, and this
   * keeps that true by construction rather than by where `takeFinish` is
   * called. A colour already in `SECTIONS` is ignored here, so it can never be
   * merged twice.
   *
   * `gloss` is a rung of the finishes' ladder (`CONFIG.graphics.spec`), `true` the
   * fittings' own. `surface` is what it is made of, for the marks painted on it up
   * close (`world/surfaceKinds.ts`): a housing's gunmetal unless it says otherwise.
   */
  paint(name: string, color: string, gloss: boolean | SpecSpec = false, surface: SurfaceKind = "gunmetal"): string {
    const spec = gloss === true ? CONFIG.graphics.spec.rifle : gloss || null;
    if (!SECTIONS.some(([, c]) => c === color)) this.paints.set(color, { name, spec, surface });
    return color;
  }

  /** `rotZ` cants a part in the xy plane; `pivot` is the rotX equivalent. */
  box(
    name: string,
    color: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    parent: PartNode = this.frame,
    rotZ = 0,
  ): Part {
    const p = new Part(`${this.prefix}_${name}`, createBox({ width: w, height: h, depth: d }));
    p.parent = parent;
    p.position.set(x, y, z);
    p.rotation.z = rotZ;
    return this.collect(color, p);
  }

  /** Cylinder laid along the barrel axis. */
  tube(
    name: string,
    color: string,
    dFront: number,
    dRear: number,
    len: number,
    x: number,
    y: number,
    z: number,
  ): Part {
    const p = new Part(
      `${this.prefix}_${name}`,
      createCylinder({ height: len, diameterTop: dFront, diameterBottom: dRear, tessellation: 10 }),
    );
    p.parent = this.frame;
    p.rotation.x = Math.PI / 2; // +y axis -> +z barrel axis
    p.position.set(x, y, z);
    return this.collect(color, p);
  }

  /** Cylinder across the weapon: pins, hinges, turrets, battery caps. */
  pin(
    name: string,
    color: string,
    dia: number,
    len: number,
    x: number,
    y: number,
    z: number,
    axis: "x" | "y" = "x",
  ): Part {
    const p = new Part(
      `${this.prefix}_${name}`,
      createCylinder({ height: len, diameter: dia, tessellation: 10 }),
    );
    p.parent = this.frame;
    if (axis === "x") p.rotation.z = Math.PI / 2; // +y axis -> +x
    p.position.set(x, y, z);
    return this.collect(color, p);
  }

  /**
   * A SLAB: a side profile (`[z, y]` points, either winding, concave allowed)
   * extruded `width` across the weapon about `x`, every long edge bevelled back
   * by `bevel` — `facet.extrude`, which carries the argument. This is the
   * primitive for anything whose character is its outline from the side: a
   * receiver, a stock, a trigger guard. `holes` are cut right through it.
   */
  slab(
    name: string,
    color: string,
    profile: readonly ProfilePoint[],
    width: number,
    bevel: number,
    x = 0,
    parent: PartNode = this.frame,
    holes: readonly (readonly ProfilePoint[])[] = [],
  ): Part {
    const p = extrude(`${this.prefix}_${name}`, profile, width, bevel, x, holes);
    p.parent = parent;
    return this.collect(color, p);
  }

  /**
   * A section TURNED about an axis — `facet.lathe`, which says which way each
   * step of it faces. The axis is parallel to the bore at (`x`, `y`), and the
   * section's own z is measured from `z`; `parent` turns it onto another.
   */
  turned(
    name: string,
    color: string,
    section: readonly TurnedPoint[],
    sides: number,
    x: number,
    y: number,
    z: number,
    parent: PartNode = this.frame,
  ): Part {
    const p = lathe(`${this.prefix}_${name}`, section, sides);
    p.parent = parent;
    p.position.set(x, y, z);
    return this.collect(color, p);
  }

  /** A knurled disc or ring from `z0` to `z1` along `parent`'s z — `facet.knurled`. */
  knurl(
    name: string,
    color: string,
    teeth: number,
    rOut: number,
    rIn: number,
    z0: number,
    z1: number,
    parent: PartNode,
    bore = 0,
  ): Part {
    const p = knurled(`${this.prefix}_${name}`, teeth, rOut, rIn, z0, z1, bore);
    p.parent = parent;
    return this.collect(color, p);
  }

  /**
   * A faceted LOFT standing up its parent's y — `facet.loft` — for the parts a
   * hand closes round: grips, foregrips, the magazine. Hung off a raking
   * `pivot`, its rings are in the pivot's frame, so a grip's swell and grooves
   * are authored straight and the rake is the pivot's job.
   */
  upright(
    name: string,
    color: string,
    rings: readonly Ring[],
    parent: PartNode = this.frame,
  ): Part {
    const p = loft(`${this.prefix}_${name}`, rings);
    p.parent = parent;
    return this.collect(color, p);
  }

  /**
   * A round shell around an axis parallel to the bore: `sides` slabs, each
   * turned to face its own facet. Used for optic housings and muzzle cages.
   *
   * Built from slabs rather than from a primitive because a hollow tube is the
   * one shape the primitives will not give you. A capped cylinder has no bore;
   * an uncapped one is a single-sided shell whose far wall vanishes when you
   * look through it, which is precisely the view an optic is for; and a torus
   * stretched along the axis would need a non-uniform scale, whose un-
   * normalised normals `renderOutline` then extrudes into a lopsided shell.
   * Facets are what the cel shader wants anyway — it flat-shades from
   * screen-space derivatives, so a smooth ring would read as a faceted one.
   *
   * Slabs are cut to meet at the OUTER radius, so they overlap inward and the
   * shell has no seams. `span` below 1 opens those joints into slots (the
   * muzzle cage); `a0` turns the whole ring, which is what puts a slot rather
   * than a strut at top dead centre.
   */
  shell(
    name: string,
    color: string,
    bore: number,
    wall: number,
    len: number,
    y: number,
    z: number,
    sides = FACETS,
    a0 = 0,
    span = 1,
  ): void {
    const rMid = bore / 2 + wall / 2;
    const w = 2 * (bore / 2 + wall) * Math.tan(Math.PI / sides) * span;
    for (let i = 0; i < sides; i++) {
      const a = a0 + (i / sides) * Math.PI * 2;
      // rotZ = -a puts the slab's own +y (its thickness axis) on the radius.
      this.box(
        `${name}${i}`,
        color,
        w,
        wall,
        len,
        Math.sin(a) * rMid,
        y + Math.cos(a) * rMid,
        z,
        this.frame,
        -a,
      );
    }
  }

  /**
   * A PICATINNY rail: a narrow spine with a run of separate dovetailed teeth
   * stood on it, and real slots between them that go down to the spine.
   *
   * A rail modelled as a bar with ribs laid over its top reads as SOLID —
   * the ribs are proud by a couple of millimetres and the bar is as wide as
   * they are, so the eye sees a plank with a pattern on it. What makes a rail
   * read as one is that you can see INTO the slots and under the flare: the
   * teeth are wider at the shoulder than at the neck, so each carries a shadow
   * line down both flanks, and each gap is a genuine step in depth that
   * `CelInk` draws as a silhouette.
   *
   * `(x, y, z0)` is the base of the rail and the centre of its first tooth;
   * the rail runs `count` teeth at `pitch` along +z, standing `height` off its
   * base toward `facing`, `width` across the flare. The spine is `BODY` and
   * the teeth `METAL`, so the rail stays a receiver-dark bar whose lands catch
   * the light — and so a finish repaints them as the fittings they are.
   */
  picatinny(
    name: string,
    x: number,
    y: number,
    z0: number,
    count: number,
    {
      width,
      height,
      pitch = 0.02,
      facing = "up",
    }: { width: number; height: number; pitch?: number; facing?: "up" | "down" | "left" | "right" },
  ): void {
    const rotZ = { up: 0, down: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[facing];
    const n = new PartNode(`${this.prefix}_${name}`);
    n.parent = this.frame;
    n.position.set(x, y, z0);
    n.rotation.z = rotZ;
    const len = (count - 1) * pitch;
    const tooth = pitch * 0.55;
    const neck = height * 0.4;
    // The spine: continuous under the whole run, as deep as the slots are cut.
    this.box(`${name}Spine`, BODY, width * 0.62, neck, len + tooth, 0, neck / 2, len / 2, n);
    for (let i = 0; i < count; i++) {
      const p = loft(`${this.prefix}_${name}Tooth`, [
        { y: neck * 0.8, w: width * 0.66, d: tooth, z: i * pitch },
        { y: height * 0.55, w: width, d: tooth, z: i * pitch },
        { y: height * 0.8, w: width, d: tooth, z: i * pitch },
        { y: height, w: width * 0.86, d: tooth, z: i * pitch },
      ]);
      p.parent = n;
      this.collect(METAL, p);
    }
  }

  /**
   * Raked sub-assembly (grip, magazine, foregrip) hung off its own pivot — a
   * build-time frame (`PartNode`) that goes with its parts once they are
   * merged, and is never a node in the scene.
   */
  pivot(
    name: string,
    x: number,
    y: number,
    z: number,
    rotX: number,
    parent: PartNode = this.frame,
  ): PartNode {
    const n = new PartNode(`${this.prefix}_${name}`);
    n.parent = parent;
    n.position.set(x, y, z);
    n.rotation.x = rotX;
    return n;
  }

  /**
   * Merges everything `collect` has gathered since the last call into one mesh
   * per colour, hangs the results off `parent`, and arms a fresh group for the
   * next caller. Run once for the weapon, once for its magazine and once per
   * optic — which is what keeps a loadout change from touching the weapon
   * underneath it, and what lets the magazine leave the weapon at all.
   *
   * Everything is still at identity under `frame` here, so the bake leaves the
   * geometry exactly where it was built. `parent` is the LIVE joint a group
   * hangs from: the root the frame stands in for, or a joint at identity
   * under it (the magazine, the round, the bolt, a sight).
   *
   * This is where a weapon's surface first becomes something drawn: each
   * group's SEGMENT is made here (`toSegment`/`segmentOf` — `drawnMesh`'s
   * inputs, and no mesh), and nowhere else but `lit`.
   */
  merge(suffix: string, parent: Joint): ViewSegment[] {
    const groups = this.target;
    this.target = new Map();
    const out: ViewSegment[] = [];
    const painted = [...this.paints].map(([color, p]) => [p.name, color, false] as const);
    const all = [...SECTIONS.map(([name, color]) => [name, color, true] as const), ...painted];
    for (const [name, color, finished] of all) {
      const parts = groups.get(color);
      if (!parts || parts.length === 0) continue;
      // A colour group of ONE is the case MergeMeshes would not do: it handed
      // the mesh straight back with its transform intact, which the new
      // parent would then apply a second time. So it is baked by hand,
      // detached first because the bake resets the local matrix — Babylon's
      // `setParent(null)` and `bakeCurrentTransformIntoVertices`, step for
      // step (`detachPart`, `bakePartTransform`), which rounds differently
      // from a merge and is why this path is kept rather than handed to
      // `mergeParts`. Same rule, and same reason, as ViewModel's arms and
      // mergeByMaterial (world/merge.ts).
      const meshName = `${this.prefix}_${suffix}_${name}`;
      let merged: ViewSegment;
      if (parts.length === 1) {
        detachPart(parts[0]);
        merged = toSegment(bakePartTransform(parts[0]));
      } else {
        merged = segmentOf(meshName, mergeParts(parts));
        merged.material = parts[0].material;
      }
      merged.name = meshName;
      merged.surface = this.paints.get(color)?.surface ?? GROUP_SURFACE[name as FinishGroup];
      this.view.hang(merged, parent);
      if (finished) this.finish.push({ mesh: merged, group: name as FinishGroup });
      out.push(merged);
    }
    return out;
  }

  /**
   * Every colour group merged since the last call, and arms a fresh list —
   * what a builder hands back as `WeaponParts.finish`.
   *
   * Called after the magazine's merge and BEFORE the optics are built, which
   * is the same seam `merge` itself is cut along and for the same reason: an
   * optic is a separate piece of kit on a rail, so a finish that repainted it
   * would paint the player's holo sight to match a rifle it is not part of.
   * A builder that forgets to call it hands back an empty list and its weapon
   * simply never takes a finish — which is what the sidearm does on purpose,
   * having none to take.
   */
  takeFinish(): FinishPart[] {
    const out = this.finish;
    this.finish = [];
    return out;
  }

  /**
   * Dresses a reticle or a tritium bead: unlit, un-outlined, and deliberately
   * NOT run through `collect` — see the header. A `Part` is made a segment
   * here (`toSegment`), at the line that built it, as it was made a mesh when
   * it was a `MeshBuilder` sphere; a merged reticle arrives as the segment
   * `segmentOf` already made of its bars.
   */
  lit(part: Part, parent: Joint, colour: string = RETICLE): ViewSegment {
    const m = part instanceof ViewSegment ? part : toSegment(part);
    this.view.hang(m, parent);
    m.material = this.mats.getEmissive(colour);
    m.metadata = { noInk: true };
    return m;
  }

}
