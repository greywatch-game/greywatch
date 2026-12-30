/**
 * heliHull.ts — The HELICOPTER's airframe: the narrow cockpit and the fairing round
 * its lower half, the sensor ball under its hood, the canopy in its frame, the boom,
 * the fin and the tailplane; and the skids it stands on.
 * Owns: `drawAirframe`, `drawSkids`, and where the two aerials are rooted.
 * Invariants:
 * - **A body one man wide and two deep.** It is 0.84 m across at the cockpit and 1.05 at the
 *   fairing, against 11.2 m long: what is wide on this aircraft is its wings.
 * - **The canopy is one unbroken line from the nose to the mast**, and what says
 *   that it is glass is its FRAME, in the skin's own colour, and the sky lying
 *   across it. Nothing can be made out through it, since there is nobody in it.
 * - The fairing's chin and the nose over the gun stand where `HeliModel.ts`'
 *   clearances put them.
 * Never: poses anything; draws what turns (`heliPower.ts`, `heliArms.ts`).
 */
import { stationAt, type Point3, type Station } from "./facet";
import { SKID_X } from "./heliFrame";
import { band, BOOM, CANOPY, CHEEKS, CORE, door, hoop, patch, seam, surfaceAt, TAIL_AT, type HeliKit } from "./heliKit";
import { both, type Drawing } from "./hullDrawing";

/** The runners: how thick, where they start and end, and where the two cross tubes stand. */
const TUBE = 0.12;
const HEEL = 0.42;
const TOE = 3.36;
const CROSS = [2.64, 0.84] as const;

/** Where the two aerials stand on the boom's back, the long one first. */
export const WHIP_FEET: readonly Point3[] = [
  [0.17, 1.5, -2.35],
  [-0.13, 1.5, -3.7],
];

/** The fin's outline from the side: raked, its foot run into the boom. */
const FIN: readonly (readonly [number, number])[] = [[-4.5, 1.49], [-5.36, 2.43], [-5.62, 2.45], [-5.74, 2.3], [-5.44, 1.3], [-5.2, 1.27], [-4.9, 1.36]];

/** The airframe into two drawings: `d`, its masses and what is seen from across a field, and `fine`, what is bolted on. */
export function drawAirframe(d: Drawing, fine: Drawing, kit: HeliKit): void {
  d.loft(CORE, kit.skin);
  d.loft(CHEEKS, kit.skin);
  d.loft(BOOM, kit.skin);
  nose(d, fine, kit);
  canopy(d, fine, kit);
  flanks(d, fine, kit);
  boom(d, fine, kit);
  tail(d, fine, kit);
  belly(d, fine, kit);
}

/** The sensor ball, the hood over it, and what looks out from the nose's corners. */
function nose(d: Drawing, fine: Drawing, kit: HeliKit): void {
  const [y, z] = [1.255, 5.09];
  // A ball as wide as the nose, with a round-headed plate let into its face: a wide
  // window over two small ones.
  d.turn([[-0.275, 0], [-0.27, 0.09], [-0.225, 0.18], [-0.14, 0.25], [-0.03, 0.288], [0.07, 0.288], [0.17, 0.255], [0.25, 0.18], [0.27, 0]], [0, y, z], "y", kit.skin, 24);
  d.turn([[-0.034, 0.284], [-0.032, 0.292], [-0.022, 0.292], [-0.02, 0.284]], [0, y, z], "y", kit.seam, 24);
  const plate = [0, 1, 2, 3, 4, 5, 6].map((k): readonly [number, number] => [Math.cos((k / 6) * Math.PI) * 0.12, 0.08 + Math.sin((k / 6) * Math.PI) * 0.1]);
  const edge: readonly (readonly [number, number])[] = [...plate, [-0.12, -0.1], [-0.07, -0.16], [0.07, -0.16], [0.12, -0.1]];
  d.plate(edge.flatMap(([x, v]): Point3[] => [[x, y + v, z + 0.18], [x, y + v, z + 0.3]]), kit.fitting);
  d.cyl(0.17, 0.02, 0.005, y + 0.075, z + 0.31, kit.gunmetal, "z");
  d.cyl(0.138, 0.01, 0.005, y + 0.075, z + 0.322, kit.glass, "z");
  fine.box(0.02, 0.07, 0.006, 0.03, y + 0.09, z + 0.326, kit.sheen);
  for (const x of [-0.052, 0.052]) {
    d.cyl(0.08, 0.016, x, y - 0.075, z + 0.307, kit.gunmetal, "z");
    d.cyl(0.058, 0.008, x, y - 0.075, z + 0.317, kit.glass, "z");
  }
  // The arms it hangs between, and the brow standing out over it.
  both((s) => {
    d.slab([[z - 0.34, 1.07], [z - 0.17, 1.1], [z - 0.07, 1.2], [z - 0.05, 1.34], [z + 0.06, 1.44], [z + 0.24, 1.48], [z + 0.24, 1.53], [z - 0.36, 1.56]], 0.04, 0.012, s * 0.306, kit.skin);
    // The louvres that let its heat out.
    for (let i = 0; i < 4; i++) fine.box(0.012, 0.01, 0.2, s * 0.327, 1.4 + i * 0.024, z - 0.16, kit.seam);
    fine.bolt([s * 0.322, 1.22, z - 0.16], [s, 0, 0], kit.fitting, 0.05, 0.012);
  });
  const hood: readonly Station[] = [
    { z: 4.7, w: 0.72, lo: 1.44, hi: 1.612, top: 0.3, bot: 0.05 },
    { z: 5.04, w: 0.68, lo: 1.47, hi: 1.604, top: 0.34, bot: 0.05 },
    { z: 5.36, w: 0.6, lo: 1.49, hi: 1.566, top: 0.5, bot: 0.05 },
  ];
  d.loft(hood, kit.skin);
  for (const x of [-0.13, 0.13]) fine.slab([[5.34, 1.49], [5.4, 1.47], [5.38, 1.42], [5.33, 1.42]], 0.02, 0.004, x, kit.fitting);
  d.box(0.46, 0.03, 0.09, 0, 1.645, 4.6, kit.skin);
  // The side's colour along the brow, for who meets it head on, and on top of the
  // hood for who is over it.
  d.box(0.44, 0.034, 0.012, 0, 1.522, 5.362, kit.accent);
  d.box(0.36, 0.012, 0.3, 0, 1.611, 4.9, kit.accent, 0.022);

  both((s) => {
    // Radar and missile warners: a cone back along the skin and a dark face looking out.
    for (const [at, r] of [[[s * 0.4, 1.34, 4.56], 0.05], [[s * 0.5, 1.35, 4.02], 0.066]] as const) {
      d.turn([[-0.2, 0], [-0.07, r * 0.86], [0.02, r], [0.05, r * 0.94]], at as Point3, "z", kit.skin, 12);
      d.cyl(r * 1.7, 0.03, at[0], at[1], at[2] + 0.055, kit.gunmetal, "z", r * 1.5);
    }
    // A pitot under each corner of the windscreen.
    fine.bar([[s * 0.37, 1.52, 4.58], [s * 0.45, 1.53, 4.6], [s * 0.45, 1.53, 4.84]], 0.018, kit.gunmetal, 6);
  });
  // The low-airspeed probe, on its crank to port.
  d.bar([[-0.31, 1.57, 4.56], [-0.32, 2.12, 4.5], [-0.32, 2.17, 4.54], [-0.32, 2.175, 4.64]], 0.036, kit.fitting, 6);
  d.turn([[0, 0], [0.01, 0.05], [0.09, 0.028], [0.17, 0.034], [0.18, 0]], [-0.32, 2.175, 4.62], "z", kit.gunmetal, 8);
  for (const y1 of [1.68, 1.98]) fine.cyl(0.052, 0.024, -0.314 - (y1 - 1.6) * 0.012, y1, 4.545 - (y1 - 1.6) * 0.09, kit.fitting, "y");
}

/** Where a canopy frame crosses the glass at `z`: its foot on the sill, its shoulder, and the edge of its roof. */
function ribAt(s: -1 | 1, foot: number, head: number): Point3[] {
  const at = stationAt(CANOPY, head);
  const y = (at.hi + at.lo) / 2 + ((at.hi - at.lo) / 2) * (1 - at.top);
  return [
    surfaceAt(CORE, s, foot, stationAt(CORE, foot).hi - 0.05, 0.004),
    [s * (at.w / 2 + 0.006), y, foot + (head - foot) * 0.45],
    [s * ((at.w / 2) * (1 - at.top) + 0.004), at.hi + 0.004, head],
  ];
}

function canopy(d: Drawing, fine: Drawing, kit: HeliKit): void {
  d.loft(CANOPY, kit.glass);
  const RIB = 0.042;
  // Three bows: the windscreen's foot, the one between the two men, and the last.
  for (const [foot, head, thick] of [[4.46, 4.6, RIB], [3.52, 3.8, 0.055], [2.5, 2.45, RIB]] as const) {
    const [port, star] = [ribAt(-1, foot, head), ribAt(1, foot, head)];
    d.bar([...port, ...star.reverse()], thick, kit.skin, 6);
  }
  both((s) => {
    const edge = CANOPY.map((at): Point3 => [s * ((at.w / 2) * (1 - at.top) + 0.004), at.hi + 0.004, at.z]);
    d.bar(edge, RIB, kit.skin, 6);
    // The sill, broad under the doors, and the strap a door is let go by.
    patch(d, CORE, s, [[4.5, 1.37], [4.5, 1.452], [2.5, 1.805], [2.5, 1.7]], 0.014, kit.skin);
    fine.box(0.012, 0.03, 0.12, s * 0.42, 1.62, 3.28, kit.gunmetal, -0.17);
    fine.box(0.012, 0.03, 0.12, s * 0.42, 1.47, 4.06, kit.gunmetal, -0.17);
    // The sky in it: bars of light leaning across the upright glass, none of them over a
    // bend in it.
    for (const [z, w] of [[3.34, 0.17], [3.08, 0.05], [2.78, 0.1], [4.1, 0.09]] as const) {
      const at = stationAt(CANOPY, z);
      const sill = stationAt(CORE, z).hi + 0.015;
      const top = (at.hi + at.lo) / 2 + ((at.hi - at.lo) / 2) * (1 - at.top) - 0.004;
      if (top - sill < 0.03) continue;
      patch(d, CANOPY, s, [[z, sill], [z + w, sill], [z + w - 0.1, top], [z - 0.1, top]], 0.002, kit.sheen);
    }
    // Hinges along the roof: each man's door opens to one side.
    for (const z of [2.66, 3.3]) fine.box(0.05, 0.03, 0.12, s * 0.2, stationAt(CANOPY, z).hi + 0.02, z, kit.fitting);
  });
  // The blade that cuts a wire, standing out of the roof's end.
  d.slab([[2.42, 2.27], [2.2, 2.27], [2.66, 2.66], [2.7, 2.66]], 0.024, 0.004, 0, kit.gunmetal);
}

/** The doors, vents and lamps down the two sides. */
function flanks(d: Drawing, fine: Drawing, kit: HeliKit): void {
  both((s) => {
    // The ammunition bay, and the row of boxes over it.
    door(d, CHEEKS, s, 2.66, 3.7, 0.86, 1.14, 0.012, kit.skin, 0.03);
    for (const z of [2.86, 3.46]) {
      fine.box(0.016, 0.075, 0.03, s * 0.522, 1.09, z, kit.fitting);
      fine.box(0.008, 0.05, 0.014, s * 0.532, 1.09, z, kit.gunmetal);
    }
    seam(fine, CHEEKS, s, [[4.7, 1.17], [3.84, 1.17], [1.2, 1.17]], kit.seam);
    seam(fine, CHEEKS, s, [[3.75, 0.88], [3.75, 1.39]], kit.seam);
    seam(fine, CHEEKS, s, [[2.58, 0.8], [2.58, 1.39]], kit.seam);
    seam(fine, CHEEKS, s, [[4.36, 1.06], [4.36, 1.36]], kit.seam);
    seam(fine, CORE, s, [[2.36, 1.42], [2.36, 2.0]], kit.seam);
    seam(fine, CORE, s, [[2.4, 1.74], [1.5, 1.74]], kit.seam);
    // A formation strip on its backing, and a vent under the wing's root with its three plugs.
    door(d, CHEEKS, s, 2.84, 3.32, 1.255, 1.315, 0.008, kit.fitting, 0.008);
    door(d, CHEEKS, s, 2.87, 3.29, 1.27, 1.3, 0.012, kit.lens, 0.004);
    door(d, CHEEKS, s, 2.32, 2.5, 0.96, 1.14, 0.014, kit.skin, 0.03);
    door(d, CHEEKS, s, 2.345, 2.475, 0.985, 1.115, 0.018, kit.dark, 0.02);
    for (const y of [0.99, 1.05, 1.11]) fine.bolt(surfaceAt(CHEEKS, s, 2.54, y), [s, 0, 0], kit.dark, 0.026, 0.006);
    // Two round louvred vents and a filler on the side behind the canopy.
    for (const z of [2.2, 2.03]) {
      d.cyl(0.13, 0.03, s * 0.418, 1.6, z, kit.fitting, "x");
      for (const y of [-0.036, -0.012, 0.012, 0.036]) fine.box(0.012, 0.012, 0.1 - Math.abs(y) * 0.8, s * 0.436, 1.6 + y, z, kit.dark);
    }
    d.cyl(0.13, 0.024, s * 0.418, 1.88, 1.78, kit.fitting, "x");
    fine.cyl(0.085, 0.036, s * 0.42, 1.88, 1.78, kit.gunmetal, "x");
    fine.box(0.012, 0.018, 0.09, s * 0.44, 1.88, 1.78, kit.fitting);
    // A step let into the skin, and the handle over it.
    door(fine, CORE, s, 1.94, 2.12, 1.96, 2.0, 0.004, kit.dark, 0.008);

    // Aft of the wing: the slot, the pair of half-moon vents and the big door they are in.
    door(d, CHEEKS, s, 0.1, 0.34, 0.95, 1.37, 0.01, kit.skin, 0.06);
    door(d, CHEEKS, s, 0.165, 0.275, 1.0, 1.32, 0.016, kit.dark, 0.045);
    for (const y of [1.06, 1.26]) fine.box(0.02, 0.022, 0.08, s * 0.482, y, 0.12, kit.fitting);
    const [vy, vz] = [1.17, -0.22];
    const moon = (r: number, side: -1 | 1, gap: number): (readonly [number, number])[] =>
      [-1, -0.7, -0.35, 0, 0.35, 0.7, 1].map((t) => [vz + side * (gap + Math.cos((t * Math.PI) / 2) * (r - gap)), vy + Math.sin((t * Math.PI) / 2) * r] as const);
    patch(d, CHEEKS, s, [...moon(0.19, -1, 0), ...moon(0.19, 1, 0)], 0.01, kit.skin);
    for (const side of [-1, 1] as const) {
      patch(d, CHEEKS, s, moon(0.15, side, 0.018), 0.014, kit.dark);
      for (let i = 0; i < 4; i++) {
        const y = vy - 0.09 + i * 0.06;
        const half = Math.sqrt(0.0225 - (y - vy) ** 2);
        door(fine, CHEEKS, s, Math.min(vz + side * 0.02, vz + side * half * 0.93), Math.max(vz + side * 0.02, vz + side * half * 0.93), y - 0.007, y + 0.007, 0.022, kit.fitting, 0.003);
      }
    }
    seam(fine, CHEEKS, s, [[0.44, 0.84], [0.44, 1.42]], kit.seam);
    seam(fine, CHEEKS, s, [[1.0, 0.9], [-0.56, 0.93]], kit.seam);
    // The ground crew's fire-bottle window and a lamp.
    d.cyl(0.12, 0.024, s * 0.484, 1.22, 0.6, kit.fitting, "x");
    d.cyl(0.075, 0.032, s * 0.486, 1.22, 0.6, kit.tail, "x");
  });
}

/** The boom: the drive shaft's cover along its back, its doors, and the stripe. */
function boom(d: Drawing, fine: Drawing, kit: HeliKit): void {
  // The cover comes down off the engine deck and runs out to the fin.
  d.loft(
    [
      { z: 0.1, w: 0.56, lo: 1.45, hi: 2.2, top: 0.3, bot: 0.05 },
      { z: -0.72, w: 0.46, lo: 1.45, hi: 2.0, top: 0.34, bot: 0.05 },
      { z: -1.24, w: 0.26, lo: 1.45, hi: 1.72, top: 0.4, bot: 0.05 },
      { z: -1.56, w: 0.17, lo: 1.45, hi: 1.63, top: 0.45, bot: 0.05 },
      { z: -4.72, w: 0.15, lo: 1.45, hi: 1.62, top: 0.45, bot: 0.05 },
    ],
    kit.skin,
  );
  for (const z of [-1.62, -2.5, -3.4, -4.2]) {
    fine.box(0.18, 0.02, 0.03, 0, 1.628, z, kit.fitting);
    both((s) => fine.box(0.02, 0.08, 0.03, s * 0.084, 1.57, z, kit.fitting));
  }
  hoop(fine, BOOM, -0.64, kit.seam);
  hoop(fine, BOOM, -2.02, kit.seam);
  hoop(fine, BOOM, -4.3, kit.seam);
  // The stripe a side is told by from either flank and from under it.
  band(d, BOOM, -3.3, -2.86, 0.007, kit.accent);
  both((s) => {
    // Flares, in their buckets.
    door(d, BOOM, s, -1.06, -0.78, 1.08, 1.32, 0.016, kit.fitting, 0.014);
    door(d, BOOM, s, -1.03, -0.81, 1.11, 1.29, 0.02, kit.dark, 0.006);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) fine.bolt(surfaceAt(BOOM, s, -1.001 + i * 0.054, 1.14 + j * 0.06, 0.018), [s, 0, 0.14], kit.gunmetal, 0.036, 0.004);
    door(d, BOOM, s, -1.8, -1.3, 1.02, 1.36, 0.009, kit.skin, 0.07);
    for (const y of [1.1, 1.28]) fine.box(0.014, 0.026, 0.05, s * 0.352, y, -1.33, kit.fitting);
    door(d, BOOM, s, -1.78, -1.3, 0.94, 0.985, 0.007, kit.fitting, 0.008);
    door(d, BOOM, s, -1.75, -1.33, 0.95, 0.975, 0.01, kit.lens, 0.004);
    seam(fine, BOOM, s, [[-0.68, 1.4], [-2.2, 1.4], [-3.9, 1.41], [-5.1, 1.44]], kit.seam);
    // A lamp standing out on its stub, and the two aerial plates.
    d.cyl(0.07, 0.14, s * 0.285, 1.24, -2.56, kit.fitting, "x");
    d.cyl(0.05, 0.02, s * 0.36, 1.24, -2.56, kit.dark, "x");
    door(fine, BOOM, s, -4.18, -3.96, 1.2, 1.34, 0.008, kit.skin, 0.02);
  });
  for (const [x, y, z] of WHIP_FEET) d.turn([[-0.02, 0.05], [0.03, 0.05], [0.05, 0.034], [0.07, 0]], [x, y, z], "y", kit.fitting, 10);
}

/** The fin with the rotor's gearbox in its head, the tailplane, and the skid that keeps both off the ground. */
function tail(d: Drawing, fine: Drawing, kit: HeliKit): void {
  d.slab(FIN, 0.12, 0.028, 0, kit.skin);
  // The shaft goes up the leading edge under a rounded cover.
  d.slab([[-4.44, 1.5], [-5.32, 2.45], [-5.46, 2.45], [-4.72, 1.6], [-4.62, 1.48]], 0.19, 0.05, 0, kit.skin);
  d.box(0.07, 0.02, 0.15, 0, 1.94, -4.86, kit.dark, 0.82);
  both((s) => {
    d.slab([[-5.0, 1.76], [-5.24, 2.02], [-5.6, 2.02], [-5.5, 1.76]], 0.02, 0.004, s * 0.056, kit.accent);
    fine.bar([[s * 0.062, 1.68, -4.98], [s * 0.062, 1.68, -5.48]], 0.012, kit.seam, 4);
    fine.bar([[s * 0.062, 2.1, -5.3], [s * 0.062, 2.1, -5.64]], 0.012, kit.seam, 4);
    // A strip lamp down the fin, and the tail's own on the boom's end.
    fine.rod([s * 0.064, 2.16, -5.5], [s * 0.064, 2.36, -5.58], 0.022, kit.lens, 6);
    d.cyl(0.07, 0.05, s * 0.125, 1.4, -5.16, kit.tail, "x");
    fine.cyl(0.09, 0.02, s * 0.112, 1.4, -5.16, kit.gunmetal, "x");
  });
  // The gearbox, half out of the fin's head, and the arm the rotor stands off on.
  const [x, y, z] = TAIL_AT;
  d.turn([[-0.13, 0], [-0.13, 0.1], [-0.05, 0.13], [0.1, 0.13], [0.15, 0.09], [0.16, 0]], [0.02, y, z], "x", kit.gunmetal, 12);
  d.rod([-0.06, y, z], [x + 0.06, y, z], 0.13, kit.gunmetal, 10, 0.09);
  fine.cyl(0.17, 0.03, -0.15, y, z, kit.fitting, "x");
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    fine.bolt([0.14, y + Math.cos(a) * 0.09, z + Math.sin(a) * 0.09], [1, 0, 0], kit.fitting, 0.028, 0.03);
  }
  fine.bar([[0.1, y - 0.1, z + 0.02], [0.09, y - 0.3, z + 0.12], [0.06, y - 0.42, z + 0.12]], 0.026, kit.rubber, 6);

  // The tailplane: square-ended, its underside flat.
  both((s) => {
    const at = (px: number, le: number, te: number, t: number): Point3[] => [
      [s * px, 1.325, le],
      [s * px, 1.325 + t, le - 0.12],
      [s * px, 1.325 + t * 0.4, te],
      [s * px, 1.325 - t * 0.2, te],
      [s * px, 1.325 - t * 0.5, le - 0.1],
    ];
    d.plate([...at(0.1, -3.84, -4.5, 0.05), ...at(1.18, -3.98, -4.5, 0.034)], kit.skin);
    d.plate([...at(1.18, -3.98, -4.5, 0.034), ...at(1.24, -4.08, -4.46, 0.02)], kit.fitting);
    fine.bar([[s * 0.22, 1.352, -4.4], [s * 1.16, 1.345, -4.4]], 0.012, kit.seam, 4);
    fine.box(0.1, 0.05, 0.4, s * 0.15, 1.325, -4.14, kit.fitting);
  });
  d.slab([[-5.02, 1.34], [-5.44, 1.34], [-5.52, 1.14], [-5.36, 1.1]], 0.08, 0.02, 0, kit.skin);
  d.bar([[0, 1.15, -5.36], [0, 1.02, -5.62], [0, 1.03, -5.72]], 0.042, kit.gunmetal, 6);
}

/** What hangs under it, all well behind the gun's circle. */
function belly(d: Drawing, fine: Drawing, kit: HeliKit): void {
  const y = 0.75;
  // The lower cutter, folded back under the gun's reach; the lamp; two aerials.
  d.slab([[3.42, y + 0.02], [3.22, y + 0.02], [3.52, 0.5], [3.58, 0.5]], 0.022, 0.004, 0, kit.gunmetal);
  d.cyl(0.2, 0.05, 0, y - 0.02, 1.7, kit.fitting, "y");
  d.cyl(0.15, 0.02, 0, y - 0.05, 1.7, kit.lens, "y");
  d.slab([[-0.86, 0.84], [-1.1, 0.86], [-1.08, 0.64], [-0.9, 0.64]], 0.03, 0.006, 0, kit.gunmetal);
  fine.box(0.09, 0.016, 0.3, 0, 0.636, -0.99, kit.gunmetal);
  d.box(0.36, 0.1, 0.4, 0, 0.75, 0.02, kit.fitting);
  d.cyl(0.18, 0.06, 0, 0.7, 0.02, kit.gunmetal, "y", 0.12);
  for (const z of [3.1, 2.1, 1.3, 0.5]) seamUnder(fine, z, kit);
}

/** A seam across the belly at `z`. */
function seamUnder(d: Drawing, z: number, kit: HeliKit): void {
  const at = stationAt(CHEEKS, z);
  const flat = (at.w / 2) * (1 - at.bot);
  d.box(flat * 2, 0.006, 0.014, 0, at.lo - 0.001, z, kit.seam);
}

/** The skids into `d` and what is clamped to them into `fine`: two runners and two sprung straps from side to side. */
export function drawSkids(d: Drawing, fine: Drawing, kit: HeliKit): void {
  const r = TUBE / 2;
  both((s) => {
    const x = s * SKID_X;
    d.rod([x, r, HEEL], [x, r, TOE], TUBE, kit.fitting, 10);
    d.bar([[x, r, TOE - 0.01], [x, r + 0.03, TOE + 0.16], [x, r + 0.1, TOE + 0.3]], TUBE, kit.fitting, 10);
    d.rod([x, r + 0.1, TOE + 0.29], [x, r + 0.135, TOE + 0.36], TUBE * 1.06, kit.lens, 10, 0.05);
    d.rod([x, r, HEEL + 0.02], [x, r, HEEL - 0.05], TUBE * 1.06, kit.lens, 10, 0.07);
    // The grip along the top, in lengths, and the shoe under it that wears.
    for (const [z0, z1] of [[0.52, 0.72], [0.98, 1.72], [1.76, 2.5], [2.8, 3.34]] as const) d.box(0.075, 0.016, z1 - z0, x, TUBE - 0.002, (z0 + z1) / 2, kit.rubber);
    d.box(0.07, 0.022, TOE - HEEL - 0.3, x, 0.011, (TOE + HEEL) / 2, kit.gunmetal);
    for (const z of [1.36, 2.1, 3.06]) fine.bar([[x, TUBE - 0.01, z - 0.03], [x, TUBE + 0.045, z - 0.02], [x, TUBE + 0.045, z + 0.02], [x, TUBE - 0.01, z + 0.03]], 0.02, kit.fitting, 5);
    fine.bar([[x, r + 0.14, TOE + 0.33], [x, r + 0.15, TOE + 0.41]], 0.022, kit.fitting, 5);
  });
  for (const z of CROSS) {
    // A flat strap that leaves the belly level and comes down upright: the arch is the spring.
    const top = 0.76;
    const line = [0, 0.2, 0.4, 0.58, 0.75, 0.9, 1].map((t): readonly [number, number] => {
      const a = (t * Math.PI) / 2;
      return [0.3 + (SKID_X - 0.3) * Math.sin(a), 0.16 + (top - 0.16) * Math.cos(a)];
    });
    d.box(0.62, 0.05, 0.13, 0, top, z, kit.fitting);
    both((s) => {
      for (let i = 0; i + 1 < line.length; i++) {
        const corners = [line[i], line[i + 1]].flatMap(([x, y], k): Point3[] => {
          const a = (([0, 0.2, 0.4, 0.58, 0.75, 0.9, 1][i + k]) * Math.PI) / 2;
          const [nx, ny] = [Math.sin(a) * 0.026, Math.cos(a) * 0.026];
          const w = 0.065 - (i + k) * 0.002;
          return [[s * (x + nx), y + ny, z - w], [s * (x + nx), y + ny, z + w], [s * (x - nx), y - ny, z - w], [s * (x - nx), y - ny, z + w]];
        });
        d.plate(corners, kit.fitting);
      }
      // Its foot, spread over the runner and pinned through.
      const x = s * SKID_X;
      d.plate([[x - 0.04, 0.05, z - 0.16], [x + 0.04, 0.05, z - 0.16], [x - 0.04, 0.05, z + 0.16], [x + 0.04, 0.05, z + 0.16], [x - 0.036, 0.11, z - 0.15], [x + 0.036, 0.11, z - 0.15], [x - 0.036, 0.11, z + 0.15], [x + 0.036, 0.11, z + 0.15], [x - 0.032, 0.25, z - 0.056], [x + 0.032, 0.25, z - 0.056], [x - 0.032, 0.25, z + 0.056], [x + 0.032, 0.25, z + 0.056]], kit.fitting);
      for (const [dz, y] of [[-0.09, 0.1], [0.09, 0.1], [-0.04, 0.17], [0.04, 0.17]] as const) fine.bolt([x + s * 0.036, y, z + dz], [s, 0, 0], kit.gunmetal, 0.028, 0.012);
      // And the clamp that holds it to the belly.
      fine.box(0.07, 0.07, 0.17, s * 0.27, top + 0.01, z, kit.gunmetal);
    });
  }
}
