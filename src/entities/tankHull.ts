/**
 * tankHull.ts — The TANK's hull: the tub between the tracks, the box over them,
 * the skirts, the engine deck and the tail. Everything its springs carry but the
 * turret.
 * Owns: `drawHull`, and the hull's own dimensions.
 * Invariants:
 * - **A long LOW box whose nose is one shallow slope.** The glacis falls 0.36 m
 *   over the front two, so from ahead the hull is a wedge under the turret and
 *   from the side its top edge is a line that only bends once.
 * - **The skirts are in two weights**: three thick bolted panels a side over the
 *   front quarter, which is where a round comes from, and light sheet behind them
 *   under a rail. Their foot is at the wheels' crowns, so the row of discs shows.
 * - Nothing on the deck stands higher than the turret's underside inside its sweep
 *   (`TURRET_Y`), and nothing above the bustle's anywhere.
 * Never: poses anything; draws what turns with the road (`tankGear.ts`).
 */
import { CONFIG } from "../config";
import type { Point3 } from "./facet";
import { DECK_Y } from "./tankFrame";
import { both, type Drawing } from "./hullDrawing";
import type { TankKit } from "./tankKit";

/**
 * How far the tub's floor stands above the face the tracks stand on: this
 * vehicle's ground clearance, and therefore the ceiling on how far its body may
 * travel DOWN onto its running gear. `CONFIG`'s `heaveBump` is sized against it: a
 * hull at full compression is one whose belly is well on its way to the road.
 */
const BELLY = 0.44;
/** Half the tub, which stands between the two belts. */
const TUB = 0.95;
/** The floor of the box over the tracks, and half that box. */
const SPONSON = 1.21;
const HALF = 1.63;
const NOSE = 3.5;
const NOSE_Y = 1.24;
const TAIL = -3.44;
/** Where the deck stops being level and the glacis begins. */
const BREAK = 1.55;
const FALL = (DECK_Y - NOSE_Y) / (NOSE - BREAK);
const TILT = Math.atan(FALL);
/** The skirts' outer face, their foot, and the rail they hang under. */
const SKIRT = CONFIG.vehicles.tank.hull.width / 2;
const FOOT = 0.855;
const RAIL = 1.265;

/** The top of the hull at `z`. */
const top = (z: number): number => (z <= BREAK ? DECK_Y : DECK_Y - (z - BREAK) * FALL);

/** The hull into two drawings: `d`, its masses and what is seen from across a field, and `fine`, what is bolted on. */
export function drawHull(d: Drawing, fine: Drawing, kit: TankKit): void {
  masses(d, kit);
  skirts(d, fine, kit);
  sides(d, fine, kit);
  glacis(d, fine, kit);
  engineDeck(d, fine, kit);
  tail(d, fine, kit);
}

function masses(d: Drawing, kit: TankKit): void {
  d.slab([[-3.36, 1.25], [-3.3, 0.72], [-2.95, BELLY], [2.45, BELLY], [NOSE - 0.03, 1.12], [NOSE - 0.03, 1.22], [3.2, 1.25]], TUB * 2, 0.02, 0, kit.armor);
  d.slab([[TAIL + 0.06, SPONSON], [TAIL, DECK_Y], [BREAK, DECK_Y], [NOSE, NOSE_Y], [NOSE - 0.02, SPONSON]], HALF * 2, 0.025, 0, kit.armor);
}

function skirts(d: Drawing, fine: Drawing, kit: TankKit): void {
  const GAP = 0.007;
  both((s) => {
    // The heavy ones: a hand thick, their fronts raked, hung on two bolts each.
    for (const [z0, z1] of [[2.5, 3.46], [1.88, 2.5], [1.24, 1.88]] as const) {
      const [a, b] = [z0 + GAP, z1 - GAP];
      const foot = z1 > 3 ? b - 0.2 : b;
      d.slab([[a, FOOT], [foot, FOOT], [b, 1.05], [b, RAIL - 0.008], [a, RAIL - 0.008]], 0.07, 0.012, s * (SKIRT - 0.035), kit.armor);
      // And the hinged lids standing on them, cut to the line of the glacis.
      d.slab([[a, RAIL + 0.008], [b, RAIL + 0.008], [b, Math.max(RAIL + 0.02, top(b) - 0.012)], [Math.max(a, BREAK), top(Math.max(a, BREAK)) - 0.012], [a, top(a) - 0.012]], 0.045, 0.01, s * (SKIRT - 0.0325), kit.armor);
      for (const z of [a + 0.09, b - 0.12]) {
        fine.bolt([s * SKIRT, RAIL - 0.07, z], [s, 0, 0], kit.fitting, 0.052, 0.02);
        fine.bolt([s * (SKIRT - 0.01), RAIL + 0.05, z], [s, 0, 0], kit.fitting, 0.04, 0.016);
      }
      // Its hinge, two knuckles on a pin, along the edge of the deck.
      const mid = (a + b) / 2;
      for (const z of [mid - 0.16, mid + 0.02]) fine.rod([s * (HALF - 0.02), top(z) + 0.012, z], [s * (HALF - 0.02), top(z + 0.13) + 0.012, z + 0.13], 0.045, kit.fitting, 8);
    }
    // The light ones, sheet on a bracket every half metre.
    const joints = [1.24, 0.38, -0.48, -1.28, -2.02, -2.68];
    for (let i = 0; i + 1 < joints.length; i++) {
      const [b, a] = [joints[i] - GAP, joints[i + 1] + GAP];
      const last = i === joints.length - 2;
      d.slab([[last ? a + 0.17 : a, FOOT], [b, FOOT], [b, RAIL - 0.03], [a, RAIL - 0.03], ...(last ? [[a, 1.03] as const] : [])], 0.03, 0.008, s * (SKIRT - 0.03), kit.armor);
      for (const z of [a + 0.08, (a + b) / 2, b - 0.08]) fine.bolt([s * (SKIRT - 0.016), RAIL - 0.075, z], [s, 0, 0], kit.fitting, 0.036);
      // The hand-hole near its foot it is lifted by.
      fine.box(0.006, 0.05, 0.12, s * (SKIRT - 0.014), FOOT + 0.07, (a + b) / 2, kit.dark);
    }
    d.box(0.03, 0.22, 0.74, s * (SKIRT - 0.03), RAIL - 0.14, -3.06, kit.armor);
    // The rail over them, in its brackets.
    d.rod([s * (SKIRT - 0.012), RAIL, 1.22], [s * (SKIRT - 0.012), RAIL, -3.4], 0.05, kit.fitting, 8);
    for (let z = 0.95; z > -3.4; z -= 0.62) fine.box(0.05, 0.075, 0.05, s * (SKIRT - 0.035), RAIL, z, kit.fitting);
    // Three steps that fold down from behind them.
    for (const [z0, z1] of [[1.98, 2.3], [0.04, 0.74], [-1.64, -0.95]] as const) {
      const [x, y] = [s * (SKIRT - 0.05), FOOT - 0.16];
      const inset = Math.min(0.14, (z1 - z0) / 4);
      fine.bar([[x, FOOT + 0.02, z0], [x, y, z0 + inset], [x, y, z1 - inset], [x, FOOT + 0.02, z1]], 0.028, kit.fitting);
      if (z1 - z0 > 0.5) for (const z of [z0 + inset + 0.02, z1 - inset - 0.02]) fine.rod([x, FOOT + 0.02, z], [x, y, z], 0.022, kit.fitting, 5);
    }
    // The nearest a man standing at it reads a side by.
    d.panel(0.5, 0.23, [s * (SKIRT - 0.012), 1.055, -2.23], "x", s, kit);
  });
}

/** The box over the tracks, above the rail: bin lids, the intake's slots and what hangs there. */
function sides(d: Drawing, fine: Drawing, kit: TankKit): void {
  const face = HALF + 0.012;
  both((s) => {
    for (const [z0, z1] of [[0.2, 1.1], [-0.92, 0.06], [-2.36, -1.52], [-3.28, -2.5]] as const) {
      const [mid, len] = [(z0 + z1) / 2, z1 - z0];
      d.box(0.03, 0.24, len, s * face, 1.44, mid, kit.armor);
      // Two hinges under it and a latch over: what makes it a lid.
      for (const z of [z0 + 0.14, z1 - 0.14]) fine.rod([s * (face + 0.016), 1.33, z - 0.05], [s * (face + 0.016), 1.33, z + 0.05], 0.032, kit.fitting, 6);
      fine.box(0.02, 0.07, 0.05, s * (face + 0.02), 1.52, mid, kit.fitting);
      fine.rod([s * (face + 0.035), 1.47, mid], [s * (face + 0.035), 1.54, mid], 0.018, kit.gunmetal, 5);
    }
    // The air intake: a dark mouth with eight upright bars across it.
    d.box(0.02, 0.22, 0.36, s * (HALF + 0.004), 1.44, -1.22, kit.dark);
    for (let i = 0; i < 8; i++) fine.box(0.03, 0.22, 0.018, s * (HALF + 0.012), 1.44, -1.375 + i * 0.044, kit.armor);
    d.box(0.034, 0.022, 0.4, s * (HALF + 0.012), 1.56, -1.22, kit.fitting);
    d.box(0.034, 0.022, 0.4, s * (HALF + 0.012), 1.32, -1.22, kit.fitting);
    // Lifting eyes on the deck's edge.
    for (const z of [1.42, -3.2]) fine.bar([[s * 1.52, DECK_Y - 0.01, z - 0.07], [s * 1.52, DECK_Y + 0.07, z - 0.04], [s * 1.52, DECK_Y + 0.07, z + 0.04], [s * 1.52, DECK_Y - 0.01, z + 0.07]], 0.03, kit.fitting, 6);
  });
}

function glacis(d: Drawing, fine: Drawing, kit: TankKit): void {
  /** A box bedded on the slope: `h` proud of it, its middle at `z`. */
  const lay = (into: Drawing, w: number, h: number, len: number, x: number, z: number, color: string, turn = 0): void =>
    into.box(w, h * 2, len, x, top(z), z, color, TILT, turn);

  // The driver: a hatch to the right of the middle, its lid, and three periscopes
  // looking over the front of it.
  lay(d, 0.86, 0.05, 0.42, 0.46, 1.82, kit.armor);
  lay(fine, 0.62, 0.066, 0.3, 0.46, 1.8, kit.fitting);
  for (const [x, turn] of [[0.18, -0.3], [0.46, 0], [0.74, 0.3]] as const) {
    lay(d, 0.22, 0.1, 0.13, x, 2.1, kit.fitting, turn);
    fine.box(0.17, 0.05, 0.014, x + Math.sin(turn) * 0.07, top(2.17) + 0.066, 2.1 + Math.cos(turn) * 0.07, kit.dark, 0, turn);
  }
  // The ammunition hatch the other side, and two rows of bolts holding the plate.
  lay(d, 0.7, 0.028, 0.56, -0.52, 2.0, kit.armor);
  for (let i = 0; i < 9; i++) {
    const x = -1.36 + i * 0.34;
    fine.bolt([x, top(2.46), 2.46], [0, 1, FALL], kit.fitting, 0.045);
  }
  // The board that turns water and mud aside, in two halves.
  both((s) => d.box(1.36, 0.1, 0.03, s * 0.66, top(2.62) + 0.03, 2.62, kit.fitting, TILT, s * 0.12));

  // Grousers in their rack across the middle: a track's teeth for ice, crossed bars on pins.
  for (let i = 0; i < 6; i++) {
    const x = -0.55 + i * 0.22;
    lay(fine, 0.17, 0.034, 0.045, x, 2.96, kit.link, 0.6);
    lay(fine, 0.17, 0.034, 0.045, x, 2.96, kit.link, -0.6);
    fine.bolt([x, top(2.96) + 0.03, 2.96], [0, 1, FALL], kit.gunmetal, 0.04, 0.02);
  }
  both((s) => {
    for (const z of [2.86, 3.06]) lay(fine, 0.66, 0.018, 0.028, s * 0.33, z, kit.fitting);

    // A headlamp under its guard, the blackout lamp beside it, and an indicator.
    const [x, z] = [s * 0.86, 3.24];
    const y = top(z) + 0.11;
    d.turn([[-0.11, 0], [-0.11, 0.05], [-0.05, 0.085], [0.06, 0.092], [0.075, 0.09], [0.075, 0.074], [0.02, 0.066]], [x, y, z], "z", kit.fitting, 16);
    d.turn([[0.022, 0.07], [0.022, 0]], [x, y, z], "z", kit.lens, 12);
    // Its hood, down to the slit it is driven by.
    d.box(0.15, 0.07, 0.01, x, y + 0.032, z + 0.052, kit.gunmetal);
    fine.box(0.09, 0.08, 0.1, x + s * 0.18, top(z) + 0.05, z, kit.fitting, TILT);
    fine.box(0.055, 0.045, 0.008, x + s * 0.18, top(z) + 0.056, z + 0.055, kit.lens, TILT);
    for (const off of [-0.14, 0.29]) {
      const at = x + s * off;
      fine.bar([[at, top(z - 0.18), z - 0.18], [at, y + 0.1, z - 0.1], [at, y + 0.1, z + 0.06], [at, top(z + 0.15), z + 0.15]], 0.026, kit.fitting, 6);
    }
    fine.rod([x - s * 0.14, y + 0.1, z - 0.02], [x + s * 0.29, y + 0.1, z - 0.02], 0.024, kit.fitting, 6);
    // Its mirror, folded flat on the wing, and the wing's own grab.
    lay(fine, 0.16, 0.03, 0.24, s * 1.4, 2.9, kit.gunmetal, s * 0.2);
    fine.bar([[s * 1.2, top(3.3), 3.3], [s * 1.2, top(3.3) + 0.09, 3.33], [s * 1.48, top(3.3) + 0.09, 3.33], [s * 1.48, top(3.3), 3.3]], 0.026, kit.fitting, 6);

    // Two shackles on the lower plate, and the rubber hung over each track.
    fine.box(0.05, 0.17, 0.12, s * 0.6, 1.02, 3.38, kit.fitting);
    fine.bar([[s * 0.52, 1.0, 3.42], [s * 0.52, 0.9, 3.46], [s * 0.68, 0.9, 3.46], [s * 0.68, 1.0, 3.42]], 0.036, kit.link, 6);
    const flap: Point3[] = [];
    for (const [a, b] of [[0.98, 0.93], [1.05, 0.82], [1.2, 0.77], [1.46, 0.77], [1.6, 0.82], [1.66, 0.93], [1.66, 1.2], [0.98, 1.2]] as const) {
      const lean = NOSE + 0.04 + (1.2 - b) * 0.09;
      flap.push([s * a, b, lean - 0.028], [s * a, b, lean]);
    }
    d.plate(flap, kit.rubber);
    d.box(0.7, 0.055, 0.05, s * 1.32, 1.2, NOSE + 0.02, kit.fitting);
    d.panel(0.36, 0.14, [s * 1.32, 1.05, NOSE + 0.066], "z", 1, kit, -0.09);
  });
}

function engineDeck(d: Drawing, fine: Drawing, kit: TankKit): void {
  const y = DECK_Y;
  both((s) => {
    // The two cooling fans, which are what an engine deck like this IS from above:
    // a shallow drum of mesh under a domed lid.
    const [x, z] = [s * 0.74, -2.72];
    d.turn([[-0.01, 0.53], [0.035, 0.52], [0.035, 0.44]], [x, y, z], "y", kit.fitting, 24);
    d.turn([[0.02, 0.44], [0.1, 0.44]], [x, y, z], "y", kit.dark, 24);
    d.turn([[0.095, 0.42], [0.095, 0.49], [0.118, 0.49], [0.142, 0.4], [0.156, 0.22], [0.16, 0]], [x, y, z], "y", kit.armor, 24);
    for (let i = 0; i < 24; i++) {
      const a = ((i + 0.5) / 24) * Math.PI * 2;
      const [px, pz] = [x + Math.cos(a) * 0.452, z + Math.sin(a) * 0.452];
      fine.rod([px, y + 0.03, pz], [px, y + 0.1, pz], 0.02, kit.fitting, 4);
    }
    fine.bolt([x, y + 0.158, z], [0, 1, 0], kit.fitting, 0.1, 0.02);

    // Louvres over the engine between the fans and the ring, in two frames.
    d.box(0.86, 0.03, 0.62, s * 0.52, y + 0.004, -1.62, kit.fitting);
    d.box(0.76, 0.034, 0.52, s * 0.52, y + 0.004, -1.62, kit.dark);
    for (let i = 0; i < 9; i++) fine.box(0.76, 0.014, 0.05, s * 0.52, y + 0.03, -1.85 + i * 0.0575, kit.armor, 0.42);
    // Bolted plates either side, and the fillers' caps.
    d.box(0.42, 0.03, 0.92, s * 1.3, y + 0.004, -1.5, kit.armor);
    for (const [bx, bz] of [[1.13, -1.9], [1.47, -1.9], [1.13, -1.1], [1.47, -1.1]] as const) fine.bolt([s * bx, y + 0.016, bz], [0, 1, 0], kit.fitting, 0.045);
    fine.turn([[0, 0.1], [0.045, 0.095], [0.055, 0.08], [0.055, 0]], [s * 1.38, y, -0.72], "y", kit.fitting, 12);
    fine.rod([s * 1.38 - 0.07, y + 0.066, -0.72], [s * 1.38 + 0.07, y + 0.066, -0.72], 0.022, kit.gunmetal, 5);
  });

  // A tow cable down each edge of the deck in its clips, an eye at either end.
  both((s) => {
    const x = (z: number): number => s * (1.53 + Math.sin(z * 2.1) * 0.012);
    const run: Point3[] = [];
    for (let z = -0.95; z >= -3.2; z -= 0.32) run.push([x(z), y + 0.03, z]);
    fine.bar(run, 0.042, kit.link, 6);
    const [a, b] = [run[0], run[run.length - 1]];
    for (const [p, dir] of [[a, 1], [b, -1]] as const) {
      fine.rod(p, [p[0], p[1], p[2] + dir * 0.13], 0.06, kit.fitting, 8, 0.05);
      const eye = p[2] + dir * 0.2;
      fine.bar([0, 1, 2, 3, 4, 5, 6].map((i): Point3 => [p[0] + Math.sin((i / 6) * Math.PI * 2) * 0.05, p[1], eye + Math.cos((i / 6) * Math.PI * 2) * 0.07]), 0.028, kit.fitting, 5);
    }
    for (const z of [-1.4, -2.2, -2.95]) fine.box(0.09, 0.05, 0.045, x(z), y + 0.034, z, kit.gunmetal);
  });
  // The tools between the fans: a shovel, a bar and a sledge, strapped down.
  fine.rod([-0.12, y + 0.03, -2.1], [-0.12, y + 0.03, -3.0], 0.034, kit.canvas, 6);
  fine.box(0.17, 0.02, 0.24, -0.12, y + 0.028, -3.12, kit.gunmetal);
  fine.rod([0.02, y + 0.028, -2.1], [0.02, y + 0.028, -3.2], 0.028, kit.gunmetal, 6);
  fine.rod([0.15, y + 0.03, -2.2], [0.15, y + 0.03, -2.98], 0.034, kit.canvas, 6);
  fine.box(0.16, 0.08, 0.09, 0.15, y + 0.045, -2.24, kit.gunmetal);
  for (const z of [-2.42, -2.84]) fine.box(0.44, 0.022, 0.05, 0.02, y + 0.048, z, kit.gunmetal);
}

function tail(d: Drawing, fine: Drawing, kit: TankKit): void {
  // The exhaust and the radiators blow out through one slatted band the whole width
  // of the hull, leaning out over everything under it.
  const [y0, y1] = [1.2, DECK_Y - 0.03];
  const lean = (y: number): number => TAIL - 0.02 - ((y - y0) / (y1 - y0)) * 0.13;
  d.slab([[TAIL + 0.1, y0], [lean(y0), y0], [lean(y1), y1], [TAIL + 0.1, y1]], HALF * 2 - 0.12, 0, 0, kit.dark);
  for (let i = 0; i < 9; i++) {
    const y = y0 + 0.022 + (i / 8) * (y1 - y0 - 0.044);
    d.box(HALF * 2 - 0.1, 0.016, 0.075, 0, y, lean(y) - 0.01, kit.armor, -0.5);
  }
  both((s) => {
    d.slab([[TAIL + 0.1, y0 - 0.02], [lean(y0) - 0.045, y0 - 0.02], [lean(y1) - 0.045, y1], [TAIL + 0.1, y1]], 0.07, 0.01, s * (HALF - 0.035), kit.armor);
    d.box(0.05, 0.36, 0.05, s * 0.55, (y0 + y1) / 2, lean((y0 + y1) / 2) - 0.025, kit.armor, 0.35);
  });
  d.box(HALF * 2, 0.036, 0.26, 0, DECK_Y - 0.012, TAIL - 0.07, kit.armor);

  // Under it: the back plate, the pintle, and the field telephone.
  const back = -3.37;
  d.box(1.8, 0.05, 0.05, 0, 1.17, back - 0.03, kit.fitting);
  // Two jaws and the pin a trailer's eye drops over, on a bolted plate.
  d.box(0.34, 0.3, 0.05, 0, 0.86, back, kit.fitting);
  for (const [x, y] of [[-0.13, 0.75], [0.13, 0.75], [-0.13, 0.97], [0.13, 0.97]] as const) fine.bolt([x, y, back - 0.025], [0, 0, -1], kit.gunmetal, 0.04);
  for (const y of [0.8, 0.92]) d.box(0.15, 0.035, 0.18, 0, y, back - 0.1, kit.fitting);
  fine.rod([0, 0.76, back - 0.15], [0, 0.985, back - 0.15], 0.045, kit.link, 8);
  fine.box(0.2, 0.26, 0.1, 0.56, 0.96, back - 0.03, kit.fitting);
  fine.box(0.15, 0.2, 0.012, 0.56, 0.96, back - 0.086, kit.gunmetal);
  d.panel(0.46, 0.18, [-0.52, 1.0, back - 0.03], "z", -1, kit);
  both((s) => {
    fine.box(0.05, 0.2, 0.16, s * 0.8, 0.78, back, kit.fitting);
    fine.bar([[s * 0.72, 0.8, back - 0.06], [s * 0.72, 0.68, back - 0.12], [s * 0.88, 0.68, back - 0.12], [s * 0.88, 0.8, back - 0.06]], 0.038, kit.link, 6);
    // Lamps in a box under the grille, and a flap to the ground's edge behind each track.
    d.box(0.68, 0.17, 0.12, s * 1.31, 1.12, back - 0.01, kit.armor);
    d.box(0.26, 0.1, 0.05, s * 1.2, 1.12, back - 0.09, kit.gunmetal);
    fine.box(0.09, 0.07, 0.012, s * 1.14, 1.12, back - 0.118, kit.tail);
    fine.box(0.08, 0.07, 0.012, s * 1.25, 1.12, back - 0.118, kit.lens);
    d.box(0.64, 0.5, 0.026, s * 1.32, 0.8, back - 0.06, kit.rubber, 0.04);
    fine.box(0.62, 0.04, 0.012, s * 1.32, 0.98, back - 0.078, kit.fitting);
    for (const x of [1.08, 1.32, 1.56]) fine.bolt([s * x, 0.98, back - 0.082], [0, 0, -1], kit.gunmetal, 0.034);
  });
}
