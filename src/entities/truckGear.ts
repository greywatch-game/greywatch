/**
 * truckGear.ts — What the TRUCK runs on: a wheel, and the four corners the wheels are
 * hung at.
 * Owns: `WHEEL_R`, `STEER_LOCK`, `drawWheel`, `drawSpare` and `drawGear`.
 * Invariants:
 * - **A turning wheel has to be seen to turn**, and a disc is the same disc a quarter of
 *   a turn on. So the tread is separate blocks, which is what the edge shows, and the
 *   face carries studs in a paler colour than the disc they stand on. Nothing on a
 *   wheel moves against the rest of it, so it is one segment.
 * - **It is big**: 1.06 m high, which is the real tyre's 1.08 with the truck standing
 *   on it at 0.98 of life. The height of the whole vehicle stands on that.
 * - The arms are on what the ground holds and not on what the springs carry.
 * Never: poses anything.
 */
import { AXLE_Z, TRACK_X } from "./truckFrame";
import type { Point3 } from "./facet";
import { both, type Drawing } from "./hullDrawing";
import { plateOf, turned, type TurnedPoint } from "./platework";
import type { TruckKit } from "./truckKit";

/** Tyre radius, which is also how high a hub is. */
export const WHEEL_R = 0.53;
const WHEEL_W = 0.35;
/** How far the front wheels turn at full lock. ~28 deg, which reads without looking broken. */
export const STEER_LOCK = 0.49;

const BLOCKS = 16;
const STUDS = 10;

/** Where a thing on a wheel is: `a` out along the axle, `r` from it, `t` round it. */
type OnWheel = (a: number, r: number, t: number) => Point3;

/** A tyre standing at `at`, its axle along `axis` and its face toward `out`. */
function wheelAt(at: Point3, axis: "x" | "z", out: -1 | 1): { on: OnWheel; dish: (d: Drawing, section: readonly TurnedPoint[], color: string, tess: number) => void; block: (d: Drawing, a: readonly [number, number], r: readonly [number, number], t: number, w: readonly [number, number], color: string, skew?: number) => void } {
  const on: OnWheel = (a, r, t) => {
    const [u, v] = [Math.cos(t) * r, Math.sin(t) * r];
    return axis === "x" ? [at[0] + out * a, at[1] + u, at[2] + v] : [at[0] + v, at[1] + u, at[2] + out * a];
  };
  return {
    on,
    dish: (d, section, color, tess) => {
      d.shapes.push([
        () => {
          // Written with its face outward. Seen in a mirror it is walked the other way,
          // or its inside is its outside.
          const mine = section.map(([a, r]) => [out * a, r] as const);
          const p = turned("truck-tyre", out < 0 ? mine.reverse() : mine, tess, axis);
          p.position.set(at[0], at[1], at[2]);
          return p;
        },
        color,
      ]);
    },
    // A block standing between two radii and two places along the axle, `w` broad at its foot and at its head.
    block: (d, a, r, t, w, color, skew = 0) => {
      const corners = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [-1, 1].map((s) => on(a[i], Math.hypot(r[j], w[j] / 2), t + (i ? skew : -skew) + s * Math.atan2(w[j] / 2, r[j])))));
      d.shapes.push([() => plateOf("truck-block", corners), color]);
    },
  };
}

/** The carcass and its tread: two rows of blocks down the middle, set half a step apart, and a lug over each shoulder. */
function drawTyre(d: Drawing, at: Point3, axis: "x" | "z", out: -1 | 1, kit: TruckKit, width = WHEEL_W): void {
  const { dish, block } = wheelAt(at, axis, out);
  const [R, h] = [WHEEL_R - 0.022, width / 2];
  dish(d, [[0.02, 0.25], [-h * 0.9, 0.27], [-h, 0.36], [-h * 0.96, R - 0.07], [-h * 0.8, R - 0.012], [-h * 0.5, R], [h * 0.5, R], [h * 0.8, R - 0.012], [h * 0.96, R - 0.07], [h, 0.36], [h * 0.92, 0.285], [h * 0.8, 0.265], [0.02, 0.25]], kit.rubber, 28);
  const step = (Math.PI * 2) / BLOCKS;
  const w = R * step;
  for (let k = 0; k < BLOCKS; k++) {
    block(d, [-h * 0.52, -0.006], [R - 0.01, WHEEL_R], k * step, [w * 0.74, w * 0.66], kit.rubber, 0.035);
    block(d, [0.006, h * 0.52], [R - 0.01, WHEEL_R], (k + 0.5) * step, [w * 0.74, w * 0.66], kit.rubber, 0.035);
    for (const e of [-1, 1] as const) {
      const a: [number, number] = e < 0 ? [-h * 0.985, -h * 0.6] : [h * 0.6, h * 0.985];
      block(d, a, [R - 0.075, WHEEL_R - 0.008], (k + (e < 0 ? 0.5 : 0)) * step, [w * 0.62, w * 0.56], kit.rubber);
    }
  }
}

/** The wheel in a spare, seen from the side that is never out: a deep dish with the hub's hole in it. */
export function drawSpare(d: Drawing, at: Point3, axis: "x" | "z", out: -1 | 1, kit: TruckKit, width: number): void {
  drawTyre(d, at, axis, out, kit, width);
  const { dish, on } = wheelAt(at, axis, out);
  const h = width / 2;
  dish(d, [[h * 0.8, 0.285], [h * 0.88, 0.28], [h * 0.88, 0.262], [-h * 0.3, 0.235], [-h * 0.42, 0.1], [-h * 0.42, 0.09]], kit.rim, 20);
  dish(d, [[-h * 0.45, 0.1], [-h * 0.45, 0]], kit.dark, 12);
  for (let k = 0; k < STUDS; k++) d.rod(on(-h * 0.45, 0.165, (k / STUDS) * Math.PI * 2), on(-h * 0.24, 0.165, (k / STUDS) * Math.PI * 2), 0.03, kit.stud, 6);
}

/** A wheel in its own joint's frame, its face toward `out`. */
export function drawWheel(d: Drawing, out: -1 | 1, kit: TruckKit): void {
  const { on, dish, block } = wheelAt([0, 0, 0], "x", out);
  drawTyre(d, [0, 0, 0], "x", out, kit);
  // The disc, dished behind its rim, a ring bolted round it to keep the tyre on with no
  // air in it, and the hub coming back out through the middle.
  dish(d, [[0.14, 0.292], [0.158, 0.288], [0.158, 0.262], [0.12, 0.252], [0.105, 0.17], [0.13, 0.15], [0.15, 0.1], [0.172, 0.094], [0.178, 0.06], [0.178, 0]], kit.rim, 20);
  dish(d, [[-0.15, 0.02], [-0.158, 0.27], [-0.146, 0.285]], kit.rim, 16);
  for (let k = 0; k < 20; k++) block(d, [0.154, 0.17], [0.266, 0.286], (k / 20) * Math.PI * 2, [0.02, 0.018], kit.stud);
  for (let k = 0; k < STUDS; k++) {
    const t = ((k + 0.5) / STUDS) * Math.PI * 2;
    d.rod(on(0.1, 0.205, t), on(0.152, 0.205, t), 0.036, kit.stud, 6, 0.026);
  }
  for (let k = 0; k < 6; k++) block(d, [0.17, 0.184], [0.064, 0.082], (k / 6) * Math.PI * 2, [0.018, 0.016], kit.stud);
}

/** Two arms, an upright, a coil and a shaft to each corner, and the two cases the shafts come out of. */
export function drawGear(d: Drawing, kit: TruckKit): void {
  for (const az of [AXLE_Z, -AXLE_Z]) {
    d.box(0.36, 0.28, 0.34, 0, WHEEL_R, az, kit.gunmetal);
    d.box(0.8, 0.09, 0.52, 0, 0.385, az, kit.gunmetal);
    d.rod([-TRACK_X + 0.15, WHEEL_R, az], [TRACK_X - 0.15, WHEEL_R, az], 0.08, kit.gunmetal);
    both((s) => {
      d.box(0.08, 0.5, 0.14, s * 0.84, WHEEL_R + 0.02, az, kit.gunmetal);
      const [lo, hi]: [Point3, Point3] = [[s * 0.83, 0.33, az], [s * 0.83, 0.78, az]];
      for (const dz of [-0.2, 0.2]) {
        d.rod([s * 0.34, 0.38, az + dz], lo, 0.065, kit.gunmetal);
        d.rod([s * 0.42, 0.76, az + dz], hi, 0.05, kit.gunmetal);
      }
      d.rod([s * 0.68, 0.38, az + 0.1], [s * 0.52, 1.05, az + 0.1], 0.13, kit.rim, 8);
      d.rod([s * 0.7, 0.32, az + 0.1], [s * 0.5, 1.15, az + 0.1], 0.06, kit.gunmetal);
    });
  }
  d.rod([-0.86, WHEEL_R + 0.02, AXLE_Z + 0.17], [0.86, WHEEL_R + 0.02, AXLE_Z + 0.17], 0.045, kit.gunmetal);
}
