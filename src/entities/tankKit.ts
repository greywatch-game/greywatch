/**
 * tankKit.ts — What a TANK is painted in, a side at a time, and the few words its
 * three drawings (`tankGear.ts`, `tankHull.ts`, `tankTurret.ts`) share.
 * Owns: `TankKit`, `TANK_KITS`, `tankPaints` and `Drawing`.
 * Invariants: **hue and accent say whose it is; silhouette cannot**, a tank being
 * one shape whoever owns it. So everything on one that is not the accent keeps
 * to its side's own hue, warm against cold, and its camouflage is VALUES of that
 * (`CONFIG.graphics.paintwork.hull.camo`). The accent is `CONFIG.teams[].color`,
 * the friend/foe colour the deploy map, the flags and the killfeed share, and
 * nothing is painted over it. The rest are stated darker than their swatches: a
 * level face takes the whole sky.
 * Never: poses anything.
 */
import { CONFIG } from "../config";
import { extrude, rodBetween, type Point3, type ProfilePoint } from "./facet";
import { plateOf, turned, type TurnedPoint } from "./platework";
import type { Box, Cyl, HullPaints, Shape } from "./vehicleRig";

export interface TankKit {
  /** Painted plate: most of the vehicle, and what is camouflaged. */
  readonly armor: string;
  /** The same paint on what was never camouflaged: wheels, hatches, brackets, hinges. */
  readonly fitting: string;
  /** Tyres, the track's pads, the flaps over it. */
  readonly rubber: string;
  /** Bare and rusting: the track's links, the tow cables. */
  readonly link: string;
  /** Blued or blacked: the machine gun, the muzzle, sights' hoods. */
  readonly gunmetal: string;
  /** What is behind a grille, a window or a muzzle: no light, so no marks. */
  readonly dark: string;
  /** Tarpaulin and the rolls in the baskets. */
  readonly canvas: string;
  /** A headlamp's glass, and a tail lamp's. Neither is lit: nothing on a hull is emissive. */
  readonly lens: string;
  readonly tail: string;
  readonly accent: string;
}

/**
 * One kit per SIDE, indexed by the VIEW and not by `Team` — see
 * `core/teamView.ts`, and `SoldierModel`'s `KITS`.
 */
export const TANK_KITS: readonly TankKit[] = [
  {
    armor: "#5c5a43",
    fitting: "#4d4b39",
    rubber: "#262523",
    link: "#4a4037",
    gunmetal: "#2c2b29",
    dark: "#141413",
    canvas: "#6a6248",
    lens: "#8b8a7d",
    tail: "#5b2620",
    accent: CONFIG.teams[0].color,
  },
  {
    armor: "#4a5057",
    fitting: "#3d4248",
    rubber: "#222427",
    link: "#403f40",
    gunmetal: "#282b2f",
    dark: "#121315",
    canvas: "#565d61",
    lens: "#82898c",
    tail: "#56262a",
    accent: CONFIG.teams[1].color,
  },
];

/** What each of a kit's colours is a coat of (`HullPaint`). */
export function tankPaints(kit: TankKit): HullPaints {
  return {
    armor: { hex: kit.armor, kind: "armour", worn: true },
    // Worn edges are the plate's alone: a bolt or a rail is all edge, and would be all wear.
    fitting: { hex: kit.fitting, kind: "steel" },
    rubber: { hex: kit.rubber, kind: "rubber" },
    link: { hex: kit.link, kind: "steel" },
    gunmetal: { hex: kit.gunmetal, kind: "steel" },
    dark: kit.dark,
    canvas: { hex: kit.canvas, kind: "cloth" },
    lens: kit.lens,
    tail: kit.tail,
    accent: kit.accent,
  };
}

/** `draw` for the left of the vehicle and then for the right. */
export function both(draw: (side: -1 | 1) => void): void {
  draw(-1);
  draw(1);
}

/** One segment's parts as they are gathered, and the shapes a tank is drawn with. */
export class Drawing {
  readonly boxes: Box[] = [];
  readonly cyls: Cyl[] = [];
  readonly shapes: Shape[] = [];

  /** `w` across, `h` up, `d` along, centred; `rotX` tips its front down, `rotY` turns it. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, rotX = 0, rotY = 0): void {
    this.boxes.push([w, h, d, x, y, z, color, rotX, rotY]);
  }

  /** A round part along an axis, `top` its other end's diameter. */
  cyl(dia: number, len: number, x: number, y: number, z: number, color: string, axis: "x" | "y" | "z", top = dia): void {
    this.cyls.push([dia, len, x, y, z, color, axis, top]);
  }

  /** A side profile extruded across X, its long edges eased by `bevel`. */
  slab(profile: readonly ProfilePoint[], width: number, bevel: number, x: number, color: string): void {
    this.shapes.push([() => extrude("tank-slab", profile, width, bevel, x), color]);
  }

  /** The convex plate with these corners. */
  plate(corners: readonly Point3[], color: string): void {
    this.shapes.push([() => plateOf("tank-plate", corners), color]);
  }

  /** A round member from one place to another: a rail, a tube, a bolt. */
  rod(a: Point3, b: Point3, d: number, color: string, tess = 6, top = d): void {
    this.shapes.push([() => rodBetween("tank-rod", a, b, d, tess, top), color]);
  }

  /** A bent bar or a hanging cable: one member through every point. */
  bar(points: readonly Point3[], d: number, color: string, tess = 5): void {
    for (let i = 0; i + 1 < points.length; i++) this.rod(points[i], points[i + 1], d, color, tess);
  }

  /** A turned part standing at `at` along `axis`; see `turned` for which way its section is walked. */
  turn(section: readonly TurnedPoint[], at: Point3, axis: "x" | "y" | "z", color: string, tess = 16): void {
    this.shapes.push([
      () => {
        const p = turned("tank-turned", section, tess, axis);
        p.position.set(at[0], at[1], at[2]);
        return p;
      },
      color,
    ]);
  }

  /**
   * A recognition panel: the side's colour on a sheet `w` by `h`, framed and barred
   * so that it is a thing bolted on and not a hole in the paint. It looks along
   * `face`, `out` which way; `lean` tips its head toward the front.
   */
  panel(w: number, h: number, at: Point3, face: "x" | "z", out: number, kit: TankKit, lean = 0): void {
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    /** A piece of it `a` across, `b` up, `t` thick, its middle at `u`, `v` on the sheet. */
    const lay = (a: number, b: number, t: number, u: number, v: number, color: string): void => {
      if (face === "x") this.box(t, b, a, at[0], at[1] + v, at[2] + u, color);
      else this.box(a, b, t, at[0] + u, at[1] + v * c, at[2] + v * s, color, lean);
    };
    lay(w, h, 0.014, 0, 0, kit.accent);
    const bar = 0.022;
    for (const e of [-1, 1]) {
      lay(w + bar, bar, 0.034, 0, (e * h) / 2, kit.fitting);
      lay(bar, h, 0.034, (e * w) / 2, 0, kit.fitting);
      lay(w, 0.009, 0.024, 0, (e * h) / 6, kit.fitting);
      for (const v of [-1, 1]) {
        const p: Point3 = face === "x" ? [at[0] + out * 0.014, at[1] + (v * h) / 2, at[2] + (e * w) / 2] : [at[0] + (e * w) / 2, at[1] + ((v * h) / 2) * c, at[2] + ((v * h) / 2) * s + out * 0.014];
        this.bolt(p, face === "x" ? [out, 0, 0] : [0, 0, out], kit.gunmetal, 0.026, 0.012);
      }
    }
  }

  /** A bolt's head standing `proud` off a face at `at`, along that face's own normal. */
  bolt(at: Point3, out: Point3, color: string, d = 0.05, proud = 0.016): void {
    const l = Math.hypot(out[0], out[1], out[2]);
    const end = at.map((c, k) => c + (out[k] / l) * proud) as unknown as Point3;
    const from = at.map((c, k) => c - (out[k] / l) * 0.01) as unknown as Point3;
    this.rod(from, end, d, color, 6, d * 0.8);
  }
}
