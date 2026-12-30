/**
 * tankGear.ts — The TANK's running gear: a belt of links each side and every
 * wheel it goes round.
 * Owns: `drawGear`, `gearLinks`, and the gear's own dimensions.
 * Invariants:
 * - **The belt is a loop with corners, not a stadium.** It lies on the ground
 *   under seven road wheels and CLIMBS from the end ones, to an idler at the nose
 *   and a sprocket at the tail that both stand clear of the ground: that rise, and
 *   the daylight under it, is most of what says main battle tank from the side.
 * - **Everything here is DRIVEN** (`HullDrive`): the links run and the wheels turn
 *   in the vertex stage by one figure a side, how many links have gone by. So a
 *   wheel may have bolts on it. Each wheel's radius is a whole number of links
 *   round, or its teeth would walk through the belt and its rim would slip on it;
 *   and `RUN_WRAP` is a number every one of them goes into, so wrapping the figure
 *   there moves nothing.
 * - It hangs off `hull` and not the sprung body: a track lies on the ground its
 *   contacts found, and the body is what moves against it.
 * Never: drives anything; reads a vehicle.
 */
import { END_Z, TRACK_X, WHEEL_REACH } from "./tankFrame";
import type { Drawing } from "./hullDrawing";
import type { TankKit } from "./tankKit";
import { plateOf, turned, type TurnedPoint } from "./platework";
import { beltPart, trackLoop, type LinkBox } from "./trackLoop";
import type { Point3 } from "./facet";
import type { HullDrive } from "./vehicleRig";

/** Road wheels a side. */
const ROAD_WHEELS = 7;
/** Links round each kind of wheel. */
const ROAD_LINKS = 12;
const SPROCKET_TEETH = 11;
const IDLER_LINKS = 10;
const ROLLER_LINKS = 4;
/** Links after which every wheel here is as it was. */
const RUN_WRAP = 660;
/** The pins' line over the ground, and over the wheels' rims. */
const UNDER = 0.056;
const OVER = 0.028;

/** The idler and the sprocket stand this far over the ground. */
const IDLER_Y = 0.83;
const SPROCKET_Y = 0.8;

/** A link's length settles every radius, and the radii settle the loop: found once, by going round a few times. */
const GEAR = (() => {
  let pitch = 0.173;
  for (let i = 0; ; i++) {
    const round = (links: number): number => (links * pitch) / (Math.PI * 2);
    const [road, idler, sprocket, roller] = [round(ROAD_LINKS), round(IDLER_LINKS), round(SPROCKET_TEETH), round(ROLLER_LINKS)];
    const hub = UNDER + OVER + road;
    const loop = trackLoop(
      [
        { y: hub, z: WHEEL_REACH, r: road + OVER },
        { y: hub, z: -WHEEL_REACH, r: road + OVER },
        { y: SPROCKET_Y, z: -END_Z, r: sprocket },
        { y: IDLER_Y, z: END_Z, r: idler + OVER },
      ],
      0.173,
    );
    if (i === 6) return { loop, road, idler, sprocket, roller, hub };
    pitch = loop.pitch;
  }
})();

/** How far `run` metres are, in links, wrapped (`HullSegment.run`). */
export function gearLinks(run: number): number {
  const links = (run / GEAR.loop.pitch) % RUN_WRAP;
  return links < 0 ? links + RUN_WRAP : links;
}

const P = GEAR.loop.pitch;

/** One link's block and the two pads on it, which is what a belt is from across a field. */
const BLOCK: readonly LinkBox[] = [{ size: [0.5, 0.05, P * 0.84], at: [0, 0, P / 2] }];
const PADS: readonly LinkBox[] = [-1, 1].map((s) => ({ size: [0.215, 0.034, P * 0.62], at: [s * 0.125, 0.04, P / 2], taper: 0.86 }));
/** The connectors clamping it to the next at the pins, and the horn that keeps the wheels astride it. */
const CLAMPS: readonly LinkBox[] = [
  ...[-1, 1].map((s): LinkBox => ({ size: [0.056, 0.074, P * 0.5], at: [s * 0.272, 0.004, 0], taper: 0.8 })),
  { size: [0.05, 0.105, P * 0.42], at: [0, -0.075, P / 2], taper: 0.55 },
];

/**
 * One side's gear into two drawings: `d`, the belt and the wheels' own shapes,
 * which is the silhouette; and `fine`, what is on them.
 */
export function drawGear(d: Drawing, fine: Drawing, side: -1 | 1, kit: TankKit): void {
  const x = side * TRACK_X;
  const { loop, hub } = GEAR;
  d.shapes.push(beltPart(loop, x, BLOCK, kit.link), beltPart(loop, x, PADS, kit.rubber));
  fine.shapes.push(beltPart(loop, x, CLAMPS, kit.link));

  /** A part of the wheel whose axle is at `y`, `z`, turned as `links` of belt go by. */
  const on = (into: Drawing, y: number, z: number, links: number) => {
    const drive: HullDrive = { wheel: { y, z, turn: (Math.PI * 2) / links } };
    return {
      dish: (section: readonly TurnedPoint[], color: string, tess = 20): void => {
        into.shapes.push([
          () => {
            // The section is written for the right-hand side, its face outward. Seen
            // in a mirror it is walked the other way, or its inside is its outside.
            const mine = section.map(([a, r]) => [side * a, r] as const);
            const p = turned("tank-wheel", side < 0 ? mine.reverse() : mine, tess);
            p.position.set(x, y, z);
            return p;
          },
          color,
          drive,
        ]);
      },
      /** A plate on the wheel, its corners as (out along the axle, radius, angle). */
      stud: (corners: readonly (readonly [number, number, number])[], color: string): void => {
        into.shapes.push([
          () => plateOf("tank-stud", corners.map(([a, r, t]): Point3 => [x + side * a, y + Math.cos(t) * r, z + Math.sin(t) * r])),
          color,
          drive,
        ]);
      },
    };
  };
  /** A block standing on a wheel's face between two radii, square to its own radius. */
  const block = (a0: number, a1: number, r0: number, r1: number, t: number, w0: number, w1: number) =>
    [a0, a1].flatMap((a) => [[r0, w0], [r1, w1]].flatMap(([r, w]) => [-1, 1].map((s) => [a, Math.hypot(r, w / 2), t + s * Math.atan2(w / 2, r)] as const)));

  const R = GEAR.road;
  for (let i = 0; i < ROAD_WHEELS; i++) {
    const z = -WHEEL_REACH + (i * WHEEL_REACH * 2) / (ROAD_WHEELS - 1);
    const wheel = on(d, hub, z, ROAD_LINKS);
    // Two tyres astride the horns, and the outer one's dish: a rim standing proud,
    // the pressing falling away inside it, and the hub coming back out.
    wheel.dish([[0.05, 0.12], [0.05, R - 0.012], [0.062, R], [0.232, R], [0.244, R - 0.012], [0.244, R - 0.05]], kit.rubber);
    wheel.dish([[-0.244, 0.12], [-0.244, R - 0.012], [-0.232, R], [-0.062, R], [-0.05, R - 0.012], [-0.05, 0.12]], kit.rubber, 16);
    wheel.dish([[0.244, R - 0.05], [0.252, R - 0.058], [0.236, R - 0.078], [0.176, R - 0.095], [0.15, 0.115], [0.168, 0.1], [0.25, 0.082], [0.262, 0.07], [0.262, 0]], kit.fitting);
    const studs = on(fine, hub, z, ROAD_LINKS);
    for (let k = 0; k < 8; k++) studs.stud(block(0.145, 0.172, 0.142, 0.17, (k / 8) * Math.PI * 2 + i, 0.028, 0.022), kit.fitting);
    studs.dish([[0.26, 0.045], [0.284, 0.04], [0.29, 0]], kit.gunmetal, 8);
    // The arm it swings on, and the bar's housing in the hull above.
    fine.rod([side * 1.02, hub, z], [side * 0.99, hub + 0.17, z + 0.32], 0.13, kit.fitting, 6, 0.17);
  }

  const idler = on(d, IDLER_Y, END_Z, IDLER_LINKS);
  const I = GEAR.idler;
  idler.dish([[0.05, 0.1], [0.05, I], [0.235, I], [0.245, I - 0.02], [0.225, I - 0.05], [0.16, I - 0.08], [0.14, 0.1], [0.2, 0.08], [0.215, 0]], kit.fitting);
  idler.dish([[-0.235, 0.1], [-0.235, I], [-0.05, I], [-0.05, 0.1]], kit.fitting, 16);

  // The sprocket: a toothed ring over each row of connectors, a web with holes
  // through it, and the final drive's cap bolted over the middle.
  const S = GEAR.sprocket;
  const sprocket = on(d, SPROCKET_Y, -END_Z, SPROCKET_TEETH);
  sprocket.dish([[-0.2, 0], [-0.2, S - 0.1], [0.2, S - 0.1], [0.2, 0.05]], kit.dark, 16);
  for (const a of [-0.272, 0.272]) {
    sprocket.dish([[a - 0.024, S - 0.12], [a - 0.024, S - 0.03], [a + 0.024, S - 0.03], [a + 0.024, S - 0.12], [a - 0.024, S - 0.12]], kit.fitting, 22);
    for (let k = 0; k < SPROCKET_TEETH; k++) {
      sprocket.stud(block(a - 0.022, a + 0.022, S - 0.05, S + 0.034, ((k + 0.5) / SPROCKET_TEETH) * Math.PI * 2, 0.09, 0.034), kit.link);
    }
  }
  const web = on(fine, SPROCKET_Y, -END_Z, SPROCKET_TEETH);
  for (let k = 0; k < 6; k++) web.stud(block(0.2, 0.262, 0.08, S - 0.1, (k / 6) * Math.PI * 2, 0.075, 0.06), kit.fitting);
  web.dish([[0.2, 0.12], [0.268, 0.112], [0.3, 0.075], [0.308, 0]], kit.fitting, 12);
  for (let k = 0; k < 10; k++) web.stud(block(0.294, 0.31, S - 0.092, S - 0.068, (k / 10) * Math.PI * 2, 0.024, 0.02), kit.gunmetal);

  // The rollers the top run rides on, seen from in front under the skirts.
  for (const z of [-1.86, -0.62, 0.62, 1.86]) {
    on(fine, 1.115 - OVER - GEAR.roller - 0.012, z, ROLLER_LINKS).dish([[-0.2, 0.03], [-0.2, GEAR.roller], [0.2, GEAR.roller], [0.2, 0]], kit.fitting, 10);
  }
}
