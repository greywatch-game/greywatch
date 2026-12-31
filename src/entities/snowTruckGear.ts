/**
 * snowTruckGear.ts — What the SNOW TRUCK runs on: a track unit, bolted on where a wheel
 * was, and the axles the four of them are hung from.
 * Owns: `drawUnit`, `drawAxles`, `unitLinks`, `HUB_Y`, `TREAD_SINK` and `UNIT_LOCK`.
 * Invariants:
 * - **A unit is a TRIANGLE**: a toothed wheel on the hub at its head, and a long flat run
 *   on the ground between two end wheels. Apart from each other, the four say truck; one
 *   long belt a side would say tank.
 * - **Everything in it is DRIVEN** (`HullDrive`) but its frame, as in `tankGear.ts`: a
 *   wheel's radius is a whole number of links round, and `RUN_WRAP` is a number each of
 *   them goes into.
 * - **The wheels run in PAIRS with a gap between them**, and the belt's horns pass down that
 *   gap (`GAP`): nothing on the axle's middle may stand out past a wheel's hub.
 * - Its head clears the arch by more than the springs give (`heaveBump`), so a bigger hub
 *   wheel or a higher `HUB_Y` owes that sum again.
 * - It is drawn about its own axle, standing on the tips of its tread: `y = 0` is those tips
 *   and `z = 0` the axle. The model hangs it `TREAD_SINK` lower.
 * Never: poses anything.
 */
import type { Point3 } from "./facet";
import { both, type Drawing } from "./hullDrawing";
import { plateOf, turned, type TurnedPoint } from "./platework";
import { UNIT_REACH } from "./snowTruckFrame";
import { beltPart, trackLoop, type LinkBox } from "./trackLoop";
import { AXLE_Z, TRACK_X } from "./truckFrame";
import type { TruckKit } from "./truckKit";
import type { HullDrive } from "./vehicleRig";

/** How high the hub is, which the unit turns on. */
export const HUB_Y = 0.75;
/**
 * How far the running gear is let down into the ground: the tread's depth, so that the belt
 * lies ON the snow. Stood on the tips of its blocks, lit snow shows between them and the
 * truck reads as floating.
 */
export const TREAD_SINK = 0.056;
/** How far a front unit steers: less than a wheel, being longer. */
export const UNIT_LOCK = 0.24;

const END_LINKS = 9;
const ROLLER_LINKS = 7;
const TEETH = 16;
/** Links after which every wheel here is as it was. */
const RUN_WRAP = END_LINKS * ROLLER_LINKS * TEETH;
/** The pins' line over the ground, and over the wheels' rims. */
const UNDER = 0.056;
const OVER = 0.014;
/** Half the belt's breadth, and half the way between the two wheels of a pair. */
const BELT = 0.2;
const GAP = 0.035;

/** A link's length settles every radius, and the radii the loop: found by going round a few times. */
const UNIT = (() => {
  let pitch = 0.11;
  for (let i = 0; ; i++) {
    const round = (links: number): number => (links * pitch) / (Math.PI * 2);
    const [end, roller, hub] = [round(END_LINKS), round(ROLLER_LINKS), round(TEETH)];
    const y = UNDER + OVER + end;
    const loop = trackLoop([{ y, z: UNIT_REACH, r: end + OVER }, { y, z: -UNIT_REACH, r: end + OVER }, { y: HUB_Y, z: 0, r: hub }], 0.11);
    if (i === 6) return { loop, end, roller, hub };
    pitch = loop.pitch;
  }
})();
const P = UNIT.loop.pitch;

/** How far `run` metres are, in links, wrapped (`HullSegment.run`). */
export function unitLinks(run: number): number {
  const links = (run / P) % RUN_WRAP;
  return links < 0 ? links + RUN_WRAP : links;
}

const BAND: readonly LinkBox[] = [{ size: [BELT * 2, 0.022, P * 1.02], at: [0, 0, P / 2] }];
/** The tread: a long block from one edge past the middle and a short one from the other, half a link on. */
const TREAD: readonly LinkBox[] = [
  { size: [0.225, 0.045, P * 0.44], at: [-0.0875, 0.033, P * 0.28], taper: 0.82 },
  { size: [0.15, 0.045, P * 0.44], at: [0.125, 0.033, P * 0.78], taper: 0.82 },
];
/** The horn down the middle, which the wheels stand astride, and the steel clips let into the belt's edges. */
const HORNS: readonly LinkBox[] = [{ size: [0.042, 0.062, P * 0.46], at: [0, -0.04, P / 2], taper: 0.6 }];
const CLIPS: readonly LinkBox[] = [-1, 1].map((s) => ({ size: [0.03, 0.034, P * 0.34], at: [s * (BELT - 0.008), 0, P * 0.53] }));

/**
 * One unit into two drawings, its face toward `side`: `d` is its shape, and `fine` what is
 * bolted on it.
 */
export function drawUnit(d: Drawing, fine: Drawing, side: -1 | 1, kit: TruckKit): void {
  const { loop } = UNIT;
  d.shapes.push(beltPart(loop, 0, BAND, kit.rubber), beltPart(loop, 0, TREAD, kit.rubber));
  fine.shapes.push(beltPart(loop, 0, HORNS, kit.rubber), beltPart(loop, 0, CLIPS, kit.stud));

  /** What turns on the axle at `y`, `z`, a turn to so many links: sections and blocks, `a` out toward the unit's face. */
  const on = (y: number, z: number, links: number) => {
    const drive: HullDrive = { wheel: { y, z, turn: (Math.PI * 2) / links } };
    return {
      dish: (into: Drawing, section: readonly TurnedPoint[], color: string, tess = 16): void => {
        into.shapes.push([
          () => {
            // Written with its face outward; on the other side it is walked the other way,
            // or its inside is its outside.
            const mine = section.map(([a, r]) => [side * a, r] as const);
            const p = turned("unit-wheel", side < 0 ? mine.reverse() : mine, tess);
            p.position.set(0, y, z);
            return p;
          },
          color,
          drive,
        ]);
      },
      /** A block between two places along the axle and two radii, at `t` round it, `w` broad at its foot and head. */
      block: (into: Drawing, a: readonly [number, number], r: readonly [number, number], t: number, w: readonly [number, number], color: string): void => {
        const corners = a.flatMap((o) => [0, 1].flatMap((j) => [-1, 1].map((s): Point3 => {
          const [q, at] = [Math.hypot(r[j], w[j] / 2), t + s * Math.atan2(w[j] / 2, r[j])];
          return [side * o, y + Math.cos(at) * q, z + Math.sin(at) * q];
        })));
        into.shapes.push([() => plateOf("unit-block", corners), color, drive]);
      },
    };
  };

  /** A pair of tyred wheels: the outer one dished to its hub, the inner a plain face. */
  const pair = (z: number, r: number, links: number, w: number, spokes: number): void => {
    const y = UNDER + OVER + r;
    const wheel = on(y, z, links);
    const [i, o, rim] = [GAP, GAP + w, r - 0.034];
    wheel.dish(d, [[i, 0.03], [i, r - 0.008], [i + 0.008, r], [o - 0.008, r], [o, r - 0.008], [o, rim]], kit.rubber);
    wheel.dish(d, [[-o, 0], [-o, r - 0.008], [-o + 0.008, r], [-i - 0.008, r], [-i, r - 0.008], [-i, 0.03]], kit.rubber, 14);
    wheel.dish(d, [[o, rim], [o + 0.005, rim - 0.006], [o - 0.012, rim - 0.018], [o - 0.03, 0.055], [o - 0.012, 0.045], [o + 0.008, 0.04], [o + 0.012, 0]], kit.rim);
    for (let k = 0; k < spokes; k++) {
      wheel.block(fine, [o - 0.04, o - 0.012], [0.045, rim - 0.012], (k / spokes) * Math.PI * 2, [0.03, 0.022], kit.stud);
    }
  };
  for (const z of [-UNIT_REACH, UNIT_REACH]) pair(z, UNIT.end, END_LINKS, 0.1, 6);
  for (const z of [-0.255, 0, 0.255]) pair(z, UNIT.roller, ROLLER_LINKS, 0.085, 5);

  // The hub wheel: two toothed rings on a drum, a web let in behind the outer one with the
  // light through it, and the truck's own hub bolted into the middle.
  const R = UNIT.hub;
  const hub = on(HUB_Y, 0, TEETH);
  hub.dish(d, [[-0.13, 0], [-0.13, R - 0.075], [0.1, R - 0.075], [0.1, 0]], kit.dark, 20);
  for (const a of [-0.115, 0.115]) {
    hub.dish(d, [[a - 0.014, R - 0.085], [a - 0.014, R - 0.03], [a + 0.014, R - 0.03], [a + 0.014, R - 0.085], [a - 0.014, R - 0.085]], kit.rim, TEETH * 2);
    for (let k = 0; k < TEETH; k++) hub.block(d, [a - 0.013, a + 0.013], [R - 0.045, R - 0.006], ((k + 0.5) / TEETH) * Math.PI * 2, [0.066, 0.028], kit.rim);
  }
  for (let k = 0; k < 8; k++) hub.block(d, [0.095, 0.122], [0.1, R - 0.07], (k / 8) * Math.PI * 2, [0.05, 0.062], kit.rim);
  hub.dish(d, [[0.1, 0.12], [0.135, 0.115], [0.142, 0.075], [0.142, 0]], kit.rim);
  for (let k = 0; k < 8; k++) hub.block(fine, [0.13, 0.156], [0.084, 0.106], ((k + 0.5) / 8) * Math.PI * 2, [0.022, 0.02], kit.stud);

  // The frame, a casting outside the wheels and its twin inside them: a beam boxed round the
  // axles, dropped at its ends, and an A up to the bearing on the hub.
  const axle = UNDER + OVER + UNIT.end;
  const low = UNDER + OVER + UNIT.roller;
  const beam: readonly (readonly [number, number])[] = [[-UNIT_REACH - 0.05, axle - 0.035], [-UNIT_REACH - 0.05, axle + 0.035], [-UNIT_REACH + 0.06, axle + 0.055], [UNIT_REACH - 0.06, axle + 0.055], [UNIT_REACH + 0.05, axle + 0.035], [UNIT_REACH + 0.05, axle - 0.035], [0.36, low - 0.035], [-0.36, low - 0.035]];
  for (const [x, main] of [[0.178, true], [-0.178, false]] as const) {
    d.slab(beam, 0.034, 0.008, side * x, kit.fitting);
    for (const s of [-1, 1]) {
      // A leg, broad at its foot and drawn in to the bearing.
      const leg: readonly (readonly [number, number])[] = [[s * 0.36, axle + 0.04], [s * 0.2, axle + 0.04], [s * 0.035, HUB_Y - 0.075], [s * 0.085, HUB_Y + 0.02]];
      d.plate([-0.015, 0.015].flatMap((t) => leg.map(([z, y]): Point3 => [side * (x + t), y, z])), kit.fitting);
    }
    // The tie across the A, and the bearing.
    d.box(0.026, 0.045, 0.3, side * x, axle + 0.19, 0, kit.fitting);
    const out = x > 0 ? side : -side;
    d.turn(out > 0 ? [[-0.02, 0], [-0.02, 0.1], [0.022, 0.1], [0.032, 0.085], [0.032, 0]] : [[-0.032, 0], [-0.032, 0.085], [-0.022, 0.1], [0.02, 0.1], [0.02, 0]], [side * x, HUB_Y, 0], "x", kit.fitting, 14);
    if (!main) continue;
    const face = side * (x + 0.017);
    for (let k = 0; k < 6; k++) {
      const t = (k / 6) * Math.PI * 2;
      fine.bolt([side * (x + 0.032), HUB_Y + Math.cos(t) * 0.066, Math.sin(t) * 0.066], [side, 0, 0], kit.gunmetal, 0.026, 0.012);
    }
    fine.cyl(0.07, 0.03, side * (x + 0.04), HUB_Y, 0, kit.gunmetal, "x");
    // An axle's nut to every wheel, and a gusset's bolts at the foot of each leg.
    for (const z of [-UNIT_REACH, UNIT_REACH]) fine.bolt([face, axle, z], [side, 0, 0], kit.gunmetal, 0.056, 0.02);
    for (const z of [-0.255, 0, 0.255]) fine.bolt([face, low + 0.005, z], [side, 0, 0], kit.gunmetal, 0.044, 0.018);
    for (const z of [-0.32, -0.24, 0.24, 0.32]) fine.bolt([side * (x + 0.015), axle + 0.07, z], [side, 0, 0], kit.gunmetal, 0.026, 0.01);
    // What keeps the belt tight: a threaded rod pushing the rear axle back, and its lock nuts.
    fine.rod([face + side * 0.012, axle + 0.012, -0.4], [face + side * 0.012, axle + 0.003, -UNIT_REACH + 0.03], 0.02, kit.stud);
    fine.box(0.03, 0.05, 0.03, face + side * 0.008, axle + 0.012, -0.4, kit.gunmetal);
    fine.box(0.026, 0.034, 0.018, face + side * 0.01, axle + 0.01, -0.445, kit.gunmetal);
  }
  // Two ties under the hub from one casting to the other.
  for (const z of [-0.13, 0.13]) d.rod([-0.178, axle + 0.19, z], [0.178, axle + 0.19, z], 0.034, kit.gunmetal);
}

/** Under the body, at each end: the case, its two shafts, and what holds a unit out from the frame. */
export function drawAxles(d: Drawing, kit: TruckKit): void {
  const inner = TRACK_X - 0.2;
  for (const z of [AXLE_Z, -AXLE_Z]) {
    d.box(0.36, 0.28, 0.34, 0, HUB_Y, z, kit.gunmetal);
    d.box(0.8, 0.09, 0.52, 0, 0.6, z, kit.gunmetal);
    both((s) => {
      d.rod([0, HUB_Y, z], [s * inner, HUB_Y, z], 0.09, kit.gunmetal);
      // The upright, two arms to it, and the coil that stands on the lower.
      d.box(0.07, 0.36, 0.15, s * (inner - 0.06), HUB_Y, z, kit.gunmetal);
      for (const dz of [-0.2, 0.2]) {
        d.rod([s * 0.34, 0.6, z + dz], [s * (inner - 0.06), 0.6, z], 0.065, kit.gunmetal);
        d.rod([s * 0.42, 0.95, z + dz], [s * (inner - 0.06), 0.91, z], 0.05, kit.gunmetal);
      }
      d.rod([s * 0.66, 0.62, z + 0.1], [s * 0.52, 1.14, z + 0.1], 0.13, kit.rim, 8);
      d.rod([s * 0.67, 0.58, z + 0.1], [s * 0.5, 1.2, z + 0.1], 0.06, kit.gunmetal);
    });
  }
  // The bar that steers the front pair.
  d.rod([-inner + 0.08, HUB_Y + 0.04, AXLE_Z + 0.17], [inner - 0.08, HUB_Y + 0.04, AXLE_Z + 0.17], 0.045, kit.gunmetal);
}
