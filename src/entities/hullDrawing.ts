/**
 * hullDrawing.ts — The words a vehicle is drawn in: one segment's parts as they are
 * gathered (`Drawing`), and the shapes `facet.ts` and `platework.ts` make of them.
 * Owns: `Drawing`, `both` and `PanelPaint`.
 * Invariants: every shape is given as a FUNCTION, so its part is made only by the
 * build that draws it (`vehicleRig.ts`' `Shape`). What a thing is painted is the
 * caller's: a colour is named by its hex, and a kit file says what it is a coat of.
 * Never: knows which vehicle it is drawing; poses anything.
 */
import { extrude, loft, loftAlongZ, rodBetween, solidBetween, type Point3, type ProfilePoint, type Ring, type Station } from "./facet";
import { ductOf, plateOf, turned, type DuctRing, type TurnedPoint } from "./platework";
import type { Box, Cyl, Shape } from "./vehicleRig";

/** The three colours a recognition panel is made of (`Drawing.panel`). */
export interface PanelPaint {
  readonly accent: string;
  readonly fitting: string;
  readonly gunmetal: string;
}

/** `draw` for the left of the vehicle and then for the right. */
export function both(draw: (side: -1 | 1) => void): void {
  draw(-1);
  draw(1);
}

/** One segment's parts as they are gathered, and the shapes a vehicle is drawn with. */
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
    this.shapes.push([() => extrude("hull-slab", profile, width, bevel, x), color]);
  }

  /** A body lying along Z, through these sections. */
  loft(stations: readonly Station[], color: string): void {
    this.shapes.push([() => loftAlongZ("hull-loft", stations), color]);
  }

  /** A body standing up Y, through these sections. */
  stack(rings: readonly Ring[], color: string): void {
    this.shapes.push([() => loft("hull-stack", rings), color]);
  }

  /** An oval shell lying along Z, open where its rings leave it open; see `ductOf` for which way they are walked. */
  duct(rings: readonly DuctRing[], color: string, sides = 16): void {
    this.shapes.push([() => ductOf("hull-duct", rings, sides), color]);
  }

  /** What runs from one outline to another, corner for corner: a wing, a blade. */
  solid(from: readonly Point3[], to: readonly Point3[], color: string): void {
    this.shapes.push([() => solidBetween("hull-solid", from, to), color]);
  }

  /** The convex plate with these corners. */
  plate(corners: readonly Point3[], color: string): void {
    this.shapes.push([() => plateOf("hull-plate", corners), color]);
  }

  /** A round member from one place to another: a rail, a tube, a bolt. */
  rod(a: Point3, b: Point3, d: number, color: string, tess = 6, top = d): void {
    this.shapes.push([() => rodBetween("hull-rod", a, b, d, tess, top), color]);
  }

  /** A bent bar or a hanging cable: one member through every point. */
  bar(points: readonly Point3[], d: number, color: string, tess = 5): void {
    for (let i = 0; i + 1 < points.length; i++) this.rod(points[i], points[i + 1], d, color, tess);
  }

  /** A turned part standing at `at` along `axis`; see `turned` for which way its section is walked. */
  turn(section: readonly TurnedPoint[], at: Point3, axis: "x" | "y" | "z", color: string, tess = 16): void {
    this.shapes.push([
      () => {
        const p = turned("hull-turned", section, tess, axis);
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
  panel(w: number, h: number, at: Point3, face: "x" | "z", out: number, kit: PanelPaint, lean = 0): void {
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
