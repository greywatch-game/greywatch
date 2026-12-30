/**
 * opticKit.ts — The fittings the sights are built out of: the clamp that grips
 * the rail, its bolts and its throw lever, a knurled cap, a lined bore, a
 * rubber eyecup, a coated lens, and the back-up irons lying folded.
 * Owns: `OpticKit` and the colours a sight is painted in. Owns no sight:
 * `optics.ts` is where they are, and where every size that a PICTURE depends on
 * is solved.
 *
 * Invariants: nothing here knows a sight's cone, so nothing here can keep a part
 * out of one — a caller hands over radii that already clear it. Every colour is
 * one no finish may reach (`WeaponBuild.paint`), but `METAL` and `RUBBER`, which
 * are only out of a finish's reach because an optic is built after `takeFinish`.
 *
 * A LENS IS ONE FACE, looking forward. The renderer draws no back faces, so from
 * the front a sight has glass in it and from behind, where the eye is, there is
 * nothing there to look through. Drawn as a disc with two sides it would black
 * out the picture.
 *
 * Contract: `docs/weapons.md`, "What the sights are built of".
 */
import { CONFIG } from "../config";
import type { ProfilePoint, TurnedPoint } from "./facet";
import type { PartNode } from "../world/parts";
import { METAL, RUBBER, type WeaponBuild } from "./weaponKit";

/**
 * THE SIGHTS' BLACK. Every sight is this black, and every accent on them but one
 * is a NEUTRAL: an optic stands on sixteen finishes it cannot be repainted to
 * match, so a housing with a hue of its own clashes with most of them. What tells
 * them apart is their SHAPE.
 *
 * It has a SATIN highlight on it, because matte at this depth a sight is a hole in
 * the kit screen's dark stage: what draws its bevels and its knurls there is the
 * light they catch. `SILVER` is the 6x's accent and the marks on the reflex's
 * buttons, and glossy, since an accent that does not catch the light is only a grey
 * ring. Every other fitting is `METAL`, which is what a weapon's own are.
 */
const BLACK = "#1c1f24";
const SILVER = "#6c7075";
/**
 * The inside of a tube: matte, near enough black, and of NO surface kind, so no
 * brush marks are painted on it. A bore's walls run along the line of sight all
 * round the picture, where a pale stroke is a smear on the eyepiece.
 */
const LINING = "#0c0d0f";
/** The coating on a lens seen from outside: a deep violet that is mostly what it reflects. */
const LENS = "#171235";
/** The strip of fibre that lights the 3.5x's reticle: the one hue on any sight, two millimetres wide. */
const FIBRE = "#a3231a";

/** Which way a fitting stands out of the sight. */
export type Way = "up" | "left" | "right" | "front" | "back";

/** One half of a section seen end on, top to bottom, `[x, y]`; the other is its mirror. */
export type HalfSection = readonly ProfilePoint[];

/** Sides to a bolt's head and to the socket sunk in it. */
export const HEX_SIDES = 6;

export class OpticKit {
  readonly black: string;
  readonly silver: string;
  readonly lining: string;
  readonly glass: string;
  readonly fibre: string;

  constructor(private readonly b: WeaponBuild) {
    this.black = b.paint("black", BLACK, CONFIG.graphics.spec.rifleSatin);
    this.silver = b.paint("silver", SILVER, true);
    this.lining = b.paint("lining", LINING, false, "none");
    this.glass = b.paint("lens", LENS, CONFIG.graphics.spec.rifleChrome, "none");
    this.fibre = b.paint("fibre", FIBRE, true, "none");
  }

  /** A pivot whose own +z points `way`: a turned or knurled part on it stands out of the sight. */
  out(name: string, way: Way, x: number, y: number, z: number): PartNode {
    const p = this.b.pivot(name, x, y, z, way === "up" ? -Math.PI / 2 : 0);
    if (way === "right") p.rotation.y = Math.PI / 2;
    else if (way === "left") p.rotation.y = -Math.PI / 2;
    else if (way === "back") p.rotation.y = Math.PI;
    return p;
  }

  /** A section drawn end on and run along the bore from `z0` to `z1`. A closed one, `[x, y]`. */
  section(
    name: string,
    color: string,
    outline: readonly ProfilePoint[],
    z0: number,
    z1: number,
    bevel: number,
    holes: readonly (readonly ProfilePoint[])[] = [],
  ): void {
    const across = this.b.pivot(`${name}Across`, 0, 0, (z0 + z1) / 2, 0);
    across.rotation.y = Math.PI / 2;
    this.b.slab(name, color, outline, z1 - z0, bevel, 0, across, holes);
  }

  /** The same, stated as its right half. */
  run(name: string, color: string, half: HalfSection, z0: number, z1: number, bevel: number): void {
    const left = half.map(([x, y]): ProfilePoint => [-x, y]).reverse();
    this.section(name, color, [...half, ...left], z0, z1, bevel);
  }

  /** An outline seen from ABOVE, `[z, x]`, `thick` about the height `y`. */
  plate(
    name: string,
    color: string,
    outline: readonly ProfilePoint[],
    y: number,
    thick: number,
    bevel: number,
    holes: readonly (readonly ProfilePoint[])[] = [],
  ): void {
    const flat = this.b.pivot(`${name}Flat`, 0, y, 0, 0);
    flat.rotation.z = Math.PI / 2;
    this.b.slab(name, color, outline, thick, bevel, 0, flat, holes);
  }

  /**
   * The CLAMP every sight stands on: a body over the rail and a jaw down each
   * side of it, turned in under the teeth. `top` is how far it stands over the
   * rail, whose top face is at `rail`.
   */
  clamp(name: string, rail: number, z0: number, z1: number, top = 0.0095, half = 0.0205): void {
    this.run(name, this.black, [
      [half - 0.0045, rail + top],
      [half - 0.0005, rail + top - 0.004],
      [half, rail + 0.001],
      [half, rail - 0.0028],
      [half - 0.0028, rail - 0.0052],
    ], z0, z1, 0.0008);
    // The parting line between the body and the jaw that is drawn up to it.
    for (const side of [-1, 1] as const) {
      this.b.box(`${name}Seam`, this.lining, 0.0008, 0.0012, z1 - z0 - 0.004, side * (half - 0.0001), rail + 0.0012, (z0 + z1) / 2);
    }
  }

  /** A plain BAND round a tube about the height `y`, its edges broken by `cut`. */
  band(name: string, color: string, y: number, z0: number, z1: number, rIn: number, rOut: number, sides: number, cut = 0.0007): void {
    this.b.turned(name, color, [
      [z0, rIn],
      [z0, rOut - cut],
      [z0 + cut, rOut],
      [z1 - cut, rOut],
      [z1, rOut - cut],
      [z1, rIn],
    ], sides, 0, y, 0);
  }

  /**
   * A riser seen end on, `top` to `bottom`: a ledge under what it carries, a waist
   * and a foot. A short rail leaves less of it, and it shrinks in proportion down
   * to nothing.
   */
  pedestal(
    name: string,
    top: number,
    bottom: number,
    z0: number,
    z1: number,
    { head, waist, foot }: { head: number; waist: number; foot: number },
  ): void {
    const room = top - bottom;
    if (room < 0.0015) return;
    const lip = Math.min(0.003, room * 0.18);
    const neck = Math.min(0.0028, room * 0.16);
    this.run(name, this.black, [
      [head, top + 0.0008],
      [head, top - lip],
      [waist, top - lip - neck],
      [waist, bottom + lip + neck],
      [foot, bottom + lip],
      [foot, bottom - 0.0006],
    ], z0, z1, 0.0007);
  }

  /** The same under something ROUND, whose radius is `r` about the height `y`: its top is a bed the tube lies in. */
  cradle(
    name: string,
    y: number,
    r: number,
    bottom: number,
    z0: number,
    z1: number,
    { spread = 0.8, waist, foot }: { spread?: number; waist: number; foot: number },
  ): void {
    const room = y - r - bottom;
    const edge = Math.sin(spread) * r;
    const top = y - Math.cos(spread) * r;
    const side: HalfSection = [
      [edge + 0.0016, top + 0.0006],
      [edge + 0.0016, top - 0.002],
      [waist, y - r - room * 0.2],
      [waist, bottom + room * 0.3],
      [foot, bottom + Math.min(0.003, room * 0.16)],
      [foot, bottom - 0.0006],
    ];
    const left = side.map(([x, v]): ProfilePoint => [-x, v]).reverse();
    const bed = Array.from({ length: 9 }, (_, i): ProfilePoint => {
      const a = -spread + (i / 8) * spread * 2;
      return [Math.sin(a) * r, y - Math.cos(a) * r];
    });
    this.section(name, this.black, [...side, ...left, ...bed], z0, z1, 0.0006);
  }

  /** A bolt's head standing `h` out, a socket in the end of it. */
  bolt(name: string, way: Way, x: number, y: number, z: number, r = 0.0042, h = 0.0028, color: string = METAL): void {
    const at = this.out(`${name}At`, way, x, y, z);
    this.b.turned(name, color, [[0, r], [h * 0.75, r], [h, r * 0.8], [h, 0]], HEX_SIDES, 0, 0, 0, at);
    this.b.turned(`${name}Socket`, this.lining, [[h + 0.0002, r * 0.45], [h + 0.0002, 0]], HEX_SIDES, 0, 0, 0, at);
  }

  /** A round pin or a screw flush with the wall it is in, slotted if it is a screw. */
  stud(name: string, way: Way, x: number, y: number, z: number, r: number, slotted = false, color: string = METAL): void {
    const at = this.out(`${name}At`, way, x, y, z);
    this.b.turned(name, color, [[-0.001, r], [0.0006, r], [0.001, r * 0.85], [0.001, 0]], 12, 0, 0, 0, at);
    if (slotted) this.b.box(`${name}Slot`, this.lining, r * 1.5, r * 0.3, 0.0004, 0, 0, 0.0011, at);
  }

  /**
   * A CAP you turn: a plain foot, a knurled skirt, a chamfered crown with a coin
   * slot across it. `h` is all of it. A cap with a `crown` colour has its top in
   * that, sunk in the skirt's rim.
   */
  cap(
    name: string,
    way: Way,
    x: number,
    y: number,
    z: number,
    { r, h, teeth = 16, foot = 0.3, crown, slot = true }: { r: number; h: number; teeth?: number; foot?: number; crown?: string; slot?: boolean },
  ): void {
    const at = this.out(`${name}At`, way, x, y, z);
    const sides = 14;
    const skirt = h * foot;
    const rim = h * 0.82;
    this.b.turned(`${name}Foot`, this.black, [[-0.002, r * 1.08], [skirt - 0.0006, r * 1.08], [skirt, r * 0.96]], sides, 0, 0, 0, at);
    this.b.knurl(`${name}Knurl`, this.black, teeth, r, r * 0.92, skirt, rim, at);
    this.b.turned(`${name}Crown`, crown ?? this.black, [[rim, r * 0.9], [h - r * 0.08, r * 0.9], [h, r * 0.8], [h, 0]], sides, 0, 0, 0, at);
    if (slot) this.b.box(`${name}Slot`, this.lining, r * 1.25, Math.max(0.0009, r * 0.16), 0.0004, 0, 0, h + 0.0001, at);
  }

  /**
   * The THROW LEVER that clamps a sight to a rail: a lug it turns on, an arm lying
   * along the clamp and a tab at the end of it kicked out for a thumb. The arm runs
   * `len` from the pivot at `z`, forward if it is positive.
   */
  lever(name: string, side: 1 | -1, y: number, z: number, len: number, x = 0.0205): void {
    const way = Math.sign(len);
    const end = z + len;
    const near = z - way * 0.0055;
    this.b.slab(name, this.black, [
      [near, y - 0.0028],
      [near, y + 0.0028],
      [z - way * 0.0025, y + 0.0055],
      [z + way * 0.003, y + 0.0055],
      [z + way * 0.0075, y + 0.0034],
      [end - way * 0.002, y + 0.0026],
      [end, y + 0.0008],
      [end, y - 0.0018],
      [end - way * 0.002, y - 0.0032],
      [z + way * 0.0065, y - 0.0036],
      [z + way * 0.003, y - 0.0055],
      [z - way * 0.0025, y - 0.0055],
    ], 0.0036, 0.0008, side * (x + 0.0016));
    this.b.slab(`${name}Tab`, this.black, [
      [end - way * 0.0085, y - 0.003],
      [end, y - 0.0018],
      [end, y + 0.0016],
      [end - way * 0.0085, y + 0.0028],
    ], 0.0028, 0.0007, side * (x + 0.0042));
    for (let i = 0; i < 3; i++) {
      this.b.box(`${name}Rib`, METAL, 0.0004, 0.0036, 0.0008, side * (x + 0.0057), y - 0.0001, end - way * (0.002 + i * 0.002));
    }
    this.stud(`${name}Pivot`, side > 0 ? "right" : "left", side * (x + 0.0036), y, z, 0.0034, true);
  }

  /**
   * A tube's BORE: one length to a step, each cut to what the view cone needs at
   * its own far rim (`boreAt`, a diameter), facing the axis and drawn alone, since
   * the housing hides the back of it. The picture is the last one's.
   */
  bore(
    name: string,
    y: number,
    z: number,
    from: number,
    steps: readonly number[],
    boreAt: (dz: number) => number,
    sides: number,
  ): void {
    let near = from;
    for (const far of steps) {
      const r = boreAt(far) / 2;
      this.b.turned(name, this.lining, [[far, r], [near, r]], sides, 0, y, z);
      near = far;
    }
  }

  /**
   * An EYECUP: a rolled rubber lip from `z0` back to front `z1`, and inside it a
   * dark throat stepping in to the bore at `z1`, so nothing between the eye and
   * the glass has an edge to catch the light. The housing it is on must begin
   * INSIDE the rubber, wider than `rIn`: its worn back edge is a pale ring round
   * the picture if any of it shows past the throat.
   */
  eyecup(name: string, y: number, z0: number, z1: number, rIn: number, rOut: number, bore: number, sides: number): void {
    const roll = (rOut - rIn) / 2;
    this.b.turned(name, RUBBER, [
      [z0 + roll * 0.7, rIn],
      [z0, rIn + roll * 0.6],
      [z0, rOut - roll * 0.6],
      [z0 + roll * 0.8, rOut],
      [z1, rOut],
    ], sides, 0, y, 0);
    this.b.turned(`${name}Throat`, this.lining, [[z1, bore], [z1, rIn], [z0 + roll * 0.7, rIn]], sides, 0, y, 0);
  }

  /**
   * A coated LENS closing a tube at `z`, `r` its clear radius: one face looking
   * forward, dark but for a crescent of its coating along the top left, which is
   * how far a curved glass hands back the sky.
   */
  lens(name: string, y: number, z: number, r: number, sides: number): void {
    this.b.turned(name, this.glass, [[0, r], [0, 0]], sides, 0, y, z);
    this.b.turned(`${name}Deep`, this.lining, [[0.0003, r * 0.8], [0.0003, 0]], 28, r * 0.13, y - r * 0.13, z);
  }

  /**
   * The back-up irons, folded flat the way they are with an optic mounted:
   * standing them up would put pillars in the middle of the picture the housing
   * exists to keep clear. Part of each OPTIC rather than of the weapon, so the
   * iron loadout can stand its own up in the same place without two sets of
   * leaves fighting over it.
   *
   * Each is a clamp with a hinge and a leaf lying over the rail off it, the rear
   * one an aperture between two ears and the front a post between two. **Neither
   * may stand over `rail` by more than it does**: the front leaf is the last thing
   * a view cone runs onto (`RAIL_REACH`), and the foot of the rear one is what is
   * nearest the eye.
   */
  foldedIrons(rail: number, rearZ: number, frontZ: number | null): void {
    const b = this.b;
    const mirror = (half: readonly ProfilePoint[]): ProfilePoint[] => [
      ...half,
      ...half.map(([z, x]): ProfilePoint => [z, -x]).reverse(),
    ];
    const round = (z: number, r: number, n: number): ProfilePoint[] =>
      Array.from({ length: n }, (_, i): ProfilePoint => {
        const a = ((i + 0.5) / n) * Math.PI * 2;
        return [z + Math.cos(a) * r, Math.sin(a) * r];
      });
    /** The clamp and the hinge, the clamp from `z0` to `z1` and the leaf hung off its `hinge` end. */
    const foot = (name: string, z0: number, z1: number, hinge: number): void => {
      this.clamp(name, rail, z0, z1, 0.0092, 0.0195);
      for (let i = 0; i < 4; i++) {
        b.box(`${name}Rib`, this.lining, 0.0175, 0.0006, 0.0012, 0, rail + 0.0093, (z0 + z1) / 2 - 0.0045 + i * 0.003);
      }
      b.pin(`${name}Hinge`, METAL, 0.0062, 0.032, 0, rail + 0.0066, hinge);
      this.bolt(`${name}Bolt`, "left", -0.0193, rail + 0.0016, (z0 + z1) / 2, 0.0036, 0.0022);
    };

    foot("rsBase", rearZ + 0.0285, rearZ + 0.058, rearZ + 0.027);
    // The leaf: two arms off the hinge, the ears either side of the aperture.
    this.plate("rsLeaf", this.black, mirror([
      [rearZ + 0.028, 0.0125],
      [rearZ + 0.012, 0.0125],
      [rearZ + 0.006, 0.0145],
      [rearZ - 0.021, 0.0145],
      [rearZ - 0.0285, 0.0118],
      [rearZ - 0.031, 0.0082],
    ]), rail + 0.0088, 0.0058, 0.0008, [round(rearZ - 0.0135, 0.0088, 16)]);
    b.box("rsPanel", this.lining, 0.0125, 0.0006, 0.0088, 0, rail + 0.0118, rearZ + 0.0095);
    const knob = this.out("rsKnobAt", "right", 0.0145, rail + 0.0086, rearZ + 0.0015);
    b.knurl("rsKnob", this.black, 12, 0.0042, 0.0036, 0, 0.0046, knob);

    if (frontZ === null) return;
    foot("fsBase", frontZ - 0.058, frontZ - 0.031, frontZ - 0.0295);
    // A fork: the ears curl in at their tips, and the post lies between them.
    this.plate("fsLeaf", this.black, mirror([
      [frontZ - 0.031, 0.0115],
      [frontZ - 0.006, 0.0115],
      [frontZ + 0.004, 0.0135],
      [frontZ + 0.021, 0.013],
      [frontZ + 0.0295, 0.0088],
      [frontZ + 0.031, 0.0066],
      [frontZ + 0.0265, 0.0062],
      [frontZ + 0.0195, 0.0088],
      [frontZ + 0.0055, 0.009],
      [frontZ + 0.001, 0.0058],
    ]), rail + 0.0078, 0.0056, 0.0006);
    b.box("fsPost", METAL, 0.0032, 0.0032, 0.0245, 0, rail + 0.0078, frontZ + 0.0115);
    b.box("fsPanel", this.lining, 0.0125, 0.0005, 0.011, 0, rail + 0.0107, frontZ - 0.0165);
  }

  /** The dark band where two lengths of a housing are screwed together, sunk under both. */
  groove(name: string, y: number, z0: number, z1: number, r: number, sides: number): void {
    this.b.turned(name, this.lining, [[z0, r], [z1, r]], sides, 0, y, 0);
  }
}

/** How far out a housing's `section` stands at `z`, by straight lines between its points: what is clamped to it is sized off this. */
export function reach(section: readonly TurnedPoint[], z: number): number {
  let out = 0;
  for (let i = 0; i + 1 < section.length; i++) {
    const [[z0, r0], [z1, r1]] = [section[i], section[i + 1]];
    if (z1 <= z0 || z < z0 || z > z1) continue;
    out = Math.max(out, r0 + ((r1 - r0) * (z - z0)) / (z1 - z0));
  }
  return out;
}
