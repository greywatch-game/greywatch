/**
 * tankTurret.ts — The TANK's turret, its main gun and the cupola's machine gun.
 * Owns: `drawTurret`, `drawGun`, `drawMgRing`, `drawMg`, and where the antennae
 * stand (`ANTENNA_FEET`, `antennaFoot`).
 * Invariants:
 * - **The face is an ARROWHEAD, and its edge is a KNIFE.** Hollow armour is bolted
 *   over a flat-sided turret: two wedges, each coming to an edge at the height of
 *   the gun and running back from it, so the front is two planes from above and two
 *   from below and never an upright. Every face of one is a single plane (it is a
 *   pentagon carried along a slant), or the light would break across it.
 * - **Behind them the turret is long and hangs over the hull**: a bustle a head
 *   clear of the engine deck, with the crew's baskets on its corners.
 * - The gun lies in the slot between the wedges and is nothing but a slim tube with
 *   one swelling on it. No brake: it is a smoothbore.
 * - **Nothing on the roof stands within 1.1 m of the machine gun's mount above its
 *   ring**, which is as far as its muzzle reaches, and no part promises a body: its
 *   butt is a pair of spade grips on a ring nobody is standing in.
 * Never: poses anything.
 */
import { CONFIG } from "../config";
import type { Point3 } from "./facet";
import { BARREL_END, TANK_FRAME, TURRET_Y } from "./tankFrame";
import { both, type Drawing } from "./hullDrawing";
import type { TankKit } from "./tankKit";

/** The highest of the roof, in the turret's own frame: the top of the collider. */
const ROOF = CONFIG.vehicles.tank.hull.height - TURRET_Y;
/** Half the turret across its own flat sides, and across the armour hung on them. */
const SIDE = 1.25;
const CHEEK = 1.37;
/** Half the slot the gun lies in. */
const SLOT = 0.34;
/** The height of the wedges' edge. */
const EDGE = 0.32;
const REAR = -2.45;

/** The roof's height at `z`: highest over the crew, falling to the gun and to the bustle's end. */
const roofAt = (z: number): number => {
  if (z > 0.1) return ROOF - ((z - 0.1) / 0.9) * 0.05;
  return ROOF - ((0.1 - z) / (0.1 - REAR)) * 0.09;
};

/** The two antenna feet, `[x, z]`: the back corners of the roof, staggered. */
export const ANTENNA_FEET = [[1.02, -1.98], [-1.02, -2.2]] as const;
/** Where a mast is hung: inside its own spring foot. */
export const antennaFoot = (i: number): Point3 => [ANTENNA_FEET[i][0], roofAt(ANTENNA_FEET[i][1]) + 0.13, ANTENNA_FEET[i][1]];

/** The turret into two drawings: `d`, its masses, and `fine`, what is bolted on. */
export function drawTurret(d: Drawing, fine: Drawing, kit: TankKit): void {
  d.turn([[-0.07, 0.94], [0.05, 0.94]], [0, 0, 0], "y", kit.dark, 24);
  d.slab([[REAR, 0.2], [-1.42, 0.16], [-1.02, 0.02], [0.98, 0.02], [0.98, roofAt(0.98)], [0.1, ROOF], [REAR, roofAt(REAR)]], SIDE * 2, 0.04, 0, kit.armor);
  wedges(d, fine, kit);
  flanks(d, fine, kit);
  bustle(d, fine, kit);
  roof(d, fine, kit);
}

function wedges(d: Drawing, fine: Drawing, kit: TankKit): void {
  const [hi, lo] = [0.74, 0.05];
  /** How far the edge runs forward between the cheek and the slot. */
  const SWEEP = 0.52;
  both((s) => {
    // The front one: its outer face, and the same five corners at the slot.
    const face = [[1.3, hi], [1.86, EDGE], [1.2, lo]] as const;
    const back = [[1.0, hi], [0.9, 0.38], [1.0, lo]] as const;
    d.plate(
      [
        ...face.flatMap(([z, y]): Point3[] => [[s * CHEEK, y, z], [s * SLOT, y, z + SWEEP]]),
        ...back.flatMap(([z, y]): Point3[] => [[s * CHEEK, y, z], [s * SLOT, y, z]]),
      ],
      kit.armor,
    );
    // The rear one lies on the turret's side behind it, its joint the same dog-leg
    // and its own back end cut the other way.
    d.slab([[-0.02, lo], [0.972, lo], [0.872, 0.38], [0.972, hi], [-0.04, hi], [0.2, 0.38]], CHEEK - SIDE, 0.012, s * (CHEEK + SIDE) / 2, kit.armor);

    /** A place on the front wedge's upper or lower face: `u` from the cheek to the slot, `v` up from the edge. */
    const on = (u: number, v: number, up: boolean): Point3 => {
      const [z1, y1] = up ? face[0] : face[2];
      return [s * (CHEEK + (SLOT - CHEEK) * u), EDGE + (y1 - EDGE) * v, 1.86 + (z1 - 1.86) * v + SWEEP * u];
    };
    const normal = (up: boolean): Point3 => {
      const [z1, y1] = up ? face[0] : face[2];
      const [dy, dz] = [y1 - EDGE, z1 - 1.86];
      // Square to the climb and to the sweep.
      const n: Point3 = [s * SWEEP * Math.abs(dy), Math.sign(dy) * Math.abs(dz) * (CHEEK - SLOT), Math.abs(dy) * (CHEEK - SLOT)];
      return n;
    };
    for (const up of [true, false]) {
      for (const u of [0.08, 0.28, 0.5, 0.72, 0.92]) fine.bolt(on(u, 0.13, up), normal(up), kit.fitting, 0.046, 0.018);
      for (const u of [0.08, 0.5, 0.92]) fine.bolt(on(u, 0.88, up), normal(up), kit.fitting, 0.046, 0.018);
    }
    // Where two men hook a crane to lift it off.
    for (const u of [0.22, 0.78]) {
      const p = on(u, 0.6, true);
      fine.bar([[p[0] - 0.05, p[1] - 0.01, p[2]], [p[0] - 0.05, p[1] + 0.05, p[2] + 0.03], [p[0] + 0.05, p[1] + 0.05, p[2] + 0.03], [p[0] + 0.05, p[1] - 0.01, p[2]]], 0.024, kit.fitting, 6);
    }

    // On the cheeks: the two slotted covers over each joint's bolts, the rail a crew
    // climbs by, and the fixings.
    const x = s * CHEEK;
    for (const y of [0.2, 0.58]) {
      const z0 = 0.95 + Math.abs(y - 0.39) * 0.1;
      fine.plate([[z0, y - 0.024], [z0 + 0.3, y - 0.024], [z0 + 0.26, y + 0.024], [z0, y + 0.024]].flatMap(([z, h]): Point3[] => [[x - s * 0.01, h, z], [x + s * 0.007, h, z]]), kit.fitting);
      for (const z of [z0 + 0.06, z0 + 0.15]) fine.bolt([x + s * 0.004, y, z], [s, 0, 0], kit.dark, 0.032, 0.008);
    }
    for (const [z, y] of [[1.14, 0.68], [1.08, 0.4], [1.42, 0.52], [1.4, 0.24], [1.1, 0.11], [0.8, 0.66], [0.5, 0.66], [0.16, 0.66], [0.8, 0.12], [0.46, 0.12], [0.12, 0.12], [0.34, 0.4]] as const) {
      fine.bolt([x, y, z], [s, 0, 0], kit.fitting, 0.044, 0.018);
    }
    for (const [z0, z1, y] of [[1.12, 1.62, 0.37], [0.28, 0.78, 0.5]] as const) {
      const out = x + s * 0.06;
      fine.bar([[x, y, z0], [out, y, z0 + 0.03], [out, y, z1 - 0.03], [x, y, z1]], 0.03, kit.fitting, 6);
      for (const z of [z0 + 0.12, z1 - 0.12]) fine.box(0.06, 0.055, 0.045, x + s * 0.028, y, z, kit.fitting);
    }
  });
}

/** The turret's own flat sides: the side's colour, and the smoke dischargers. */
function flanks(d: Drawing, fine: Drawing, kit: TankKit): void {
  both((s) => {
    const x = s * SIDE;
    d.panel(0.46, 0.3, [x + s * 0.008, 0.46, -0.45], "x", s, kit);
    // Four pairs of tubes looking out and up over the front quarter, on one shelf.
    d.box(0.13, 0.03, 1.34, x + s * 0.06, 0.26, -1.52, kit.fitting);
    d.box(0.014, 0.07, 1.34, x + s * 0.124, 0.265, -1.52, kit.fitting);
    const [ox, oy, oz] = [0.62 * s, 0.42, 0.66];
    for (let i = 0; i < 4; i++) {
      const z = -2.06 + i * 0.35;
      for (const [dy, dz] of [[0, 0], [0.15, -0.08]] as const) {
        const a: Point3 = [x + s * 0.05, 0.36 + dy, z + dz];
        const at = (t: number): Point3 => [a[0] + ox * t, a[1] + oy * t, a[2] + oz * t];
        d.rod(at(0), at(0.08), 0.1, kit.fitting, 8);
        d.rod(at(0.08), at(0.26), 0.092, kit.gunmetal, 10);
        fine.rod(at(0.12), at(0.145), 0.106, kit.gunmetal, 10);
        fine.rod(at(0.262), at(0.266), 0.066, kit.dark, 8);
      }
      // The bracket they are bolted through and its hoop.
      fine.rod([x + s * 0.02, 0.27, z - 0.02], [x + s * 0.06, 0.56, z - 0.1], 0.035, kit.fitting, 5);
      fine.bar([[x + s * 0.14, 0.3, z + 0.11], [x + s * 0.23, 0.42, z + 0.16], [x + s * 0.21, 0.63, z + 0.08], [x + s * 0.04, 0.62, z - 0.03]], 0.022, kit.fitting, 5);
    }
    // The tube the cleaning staff's flags ride in, upright at the corner.
    d.cyl(0.13, 0.5, x + s * 0.055, 0.47, REAR + 0.1, kit.fitting, "y");
    fine.cyl(0.145, 0.03, x + s * 0.055, 0.7, REAR + 0.1, kit.gunmetal, "y");
    fine.box(0.04, 0.05, 0.16, x + s * 0.02, 0.6, REAR + 0.1, kit.gunmetal);
    // Weld line and step under the hatches.
    fine.bar([[x, 0.2, -0.72], [x + s * 0.07, 0.2, -0.7], [x + s * 0.07, 0.2, -0.36], [x, 0.2, -0.34]], 0.026, kit.fitting, 6);
  });
}

/** What hangs on the back: a locker in the middle and a basket each side of it. */
function bustle(d: Drawing, fine: Drawing, kit: TankKit): void {
  d.slab([[REAR - 0.36, 0.26], [REAR + 0.02, 0.22], [REAR + 0.02, 0.7], [REAR - 0.32, 0.7]], 0.8, 0.02, 0, kit.armor);
  d.panel(0.58, 0.17, [0, 0.5, REAR - 0.352], "z", -1, kit, 0.09);
  both((s) => {
    fine.box(0.05, 0.09, 0.03, s * 0.3, 0.68, REAR - 0.335, kit.fitting);
    fine.rod([s * 0.3, 0.6, REAR - 0.35], [s * 0.3, 0.7, REAR - 0.34], 0.018, kit.gunmetal, 5);

    const [x0, x1, back] = [0.45, 1.22, REAR - 0.52];
    const corners = (y: number): Point3[] => [[s * x0, y, REAR], [s * x0, y, back], [s * (x1 - 0.1), y, back], [s * x1, y, back + 0.1], [s * x1, y, REAR]];
    d.box(x1 - x0, 0.02, 0.5, (s * (x0 + x1)) / 2, 0.22, REAR - 0.25, kit.fitting);
    for (const y of [0.22, 0.66]) d.bar(corners(y), 0.034, kit.fitting, 6);
    for (const y of [0.33, 0.44, 0.55]) fine.bar(corners(y), 0.018, kit.fitting, 4);
    for (let i = 0; i <= 5; i++) {
      const x = s * (x0 + ((x1 - 0.1 - x0) * i) / 5);
      fine.rod([x, 0.22, back], [x, 0.66, back], 0.018, kit.fitting, 4);
    }
    for (const z of [REAR - 0.14, REAR - 0.28, REAR - 0.42]) fine.rod([s * x1, 0.22, z], [s * x1, 0.66, z], 0.018, kit.fitting, 4);

    // What the crew has in it: a sheet thrown over the heap, tied, and two bedrolls.
    const heap: Point3[] = [];
    for (const [x, z, h] of [[0.49, 0.03, 0.62], [0.8, 0.02, 0.74], [1.17, 0.04, 0.6], [0.49, 0.44, 0.52], [0.84, 0.46, 0.63], [1.1, 0.45, 0.5]] as const) heap.push([s * x, h, REAR - z], [s * x, 0.24, REAR - z]);
    d.plate(heap, kit.canvas);
    d.rod([s * 0.52, 0.72, REAR - 0.36], [s * 1.12, 0.69, REAR - 0.33], 0.18, kit.canvas, 10);
    for (const x of [0.64, 0.98]) fine.rod([s * x, 0.713, REAR - 0.354], [s * (x + 0.035), 0.711, REAR - 0.352], 0.19, kit.gunmetal, 10);
  });
}

function roof(d: Drawing, fine: Drawing, kit: TankKit): void {
  // The gunner's sight: an armoured box let into the right cheek, its two doors
  // standing open either side of a dark window.
  {
    const [x, z] = [0.7, 0.62];
    d.slab([[z - 0.36, 0.76], [z + 0.3, 0.76], [z + 0.3, 0.985], [z - 0.24, 1.0], [z - 0.36, 0.95]], 0.52, 0.015, x, kit.armor);
    d.box(0.4, 0.15, 0.02, x, 0.89, z + 0.3, kit.dark);
    both((s) => d.box(0.022, 0.2, 0.24, x + s * 0.3, 0.88, z + 0.4, kit.armor, 0, s * 0.22));
    fine.box(0.5, 0.02, 0.16, x, 0.992, z + 0.36, kit.fitting, 0.06);
    for (const dx of [-0.19, 0.19]) for (const dz of [-0.16, 0.2]) fine.bolt([x + dx, 0.995, z + dz], [0, 1, 0], kit.fitting, 0.04);
  }
  // The commander: six blocks of glass round a low ring, and a lid.
  {
    const [x, z] = [0.6, -0.16];
    const y = roofAt(z) - 0.01;
    d.turn([[0, 0.47], [0.055, 0.45], [0.055, 0.34], [0.12, 0.33], [0.145, 0.3], [0.15, 0]], [x, y, z], "y", kit.armor, 20);
    for (let i = 0; i < 6; i++) {
      const a = ((i - 2.5) / 6) * Math.PI * 2;
      const [sx, cz] = [Math.sin(a), Math.cos(a)];
      d.box(0.2, 0.095, 0.1, x + sx * 0.385, y + 0.09, z + cz * 0.385, kit.fitting, 0, a);
      fine.box(0.155, 0.052, 0.012, x + sx * 0.438, y + 0.098, z + cz * 0.438, kit.dark, 0, a);
    }
    fine.bar([[x - 0.1, y + 0.15, z - 0.08], [x - 0.1, y + 0.19, z - 0.08], [x + 0.1, y + 0.19, z - 0.08], [x + 0.1, y + 0.15, z - 0.08]], 0.022, kit.gunmetal, 6);
    fine.box(0.12, 0.05, 0.07, x, y + 0.13, z - 0.34, kit.fitting);
  }
  // His panoramic sight on its drum behind him, looking wherever it was left.
  {
    const [x, z] = [0.24, -1.0];
    const y = roofAt(z) - 0.01;
    d.turn([[0, 0.29], [0.03, 0.28], [0.03, 0.235], [0.12, 0.23], [0.135, 0.21], [0.135, 0]], [x, y, z], "y", kit.fitting, 18);
    d.slab([[z - 0.19, y + 0.13], [z + 0.13, y + 0.13], [z + 0.13, y + 0.385], [z - 0.08, y + 0.385], [z - 0.19, y + 0.31]], 0.3, 0.012, x, kit.fitting);
    d.box(0.2, 0.17, 0.014, x, y + 0.27, z + 0.132, kit.dark);
    both((s) => fine.box(0.02, 0.25, 0.09, x + s * 0.14, y + 0.26, z + 0.16, kit.fitting));
    fine.box(0.3, 0.02, 0.1, x, y + 0.386, z + 0.15, kit.fitting);
    for (const h of [0.2, 0.32]) both((s) => fine.bolt([x + s * 0.15, y + h, z - 0.04], [s, 0, 0], kit.gunmetal, 0.03));
  }
  // The loader's ring, which the machine gun runs round, with its lid shut.
  {
    const [x, , z] = TANK_FRAME.mgMountAt;
    const y = roofAt(z) - 0.01;
    d.turn([[0, 0.47], [0.05, 0.44], [0.12, 0.43], [0.12, 0.35], [0.05, 0.34]], [x, y, z], "y", kit.fitting, 22);
    d.turn([[0.05, 0.345], [0.075, 0.32], [0.085, 0]], [x, y, z], "y", kit.armor, 18);
    fine.rod([x - 0.1, y + 0.105, z - 0.12], [x + 0.1, y + 0.105, z - 0.12], 0.024, kit.gunmetal, 6);
  }

  // Blow-off panels over the ammunition, their bolts, and the bustle's lids.
  both((s) => {
    const z = -1.72;
    d.box(0.74, 0.03, 0.78, s * 0.42, roofAt(z), z, kit.armor, -0.035);
    for (const [bx, bz] of [[0.1, -2.05], [0.74, -2.05], [0.1, -1.72], [0.74, -1.72], [0.1, -1.4], [0.74, -1.4]] as const) fine.bolt([s * bx, roofAt(bz) + 0.014, bz], [0, 1, 0], kit.fitting, 0.042);
    for (const lz of [-0.72, 0.42]) {
      const e = roofAt(lz) - 0.01;
      fine.bar([[s * 1.14, e, lz - 0.07], [s * 1.14, e + 0.08, lz - 0.04], [s * 1.14, e + 0.08, lz + 0.04], [s * 1.14, e, lz + 0.07]], 0.032, kit.fitting, 6);
    }
  });
  d.box(0.36, 0.014, 0.36, -0.44, roofAt(-0.86) + 0.004, -0.86, kit.accent, -0.035);
  // A ventilator, and the wind sensor at the very back, on a stalk short enough to
  // stay out of the cupola gun's picture astern.
  d.turn([[0, 0.16], [0.05, 0.155], [0.075, 0.1], [0.08, 0]], [-1.0, roofAt(-1.2) - 0.01, -1.2], "y", kit.armor, 14);
  fine.rod([0.12, roofAt(-2.32), -2.32], [0.12, roofAt(-2.32) + 0.09, -2.32], 0.03, kit.fitting, 6);
  fine.cyl(0.06, 0.09, 0.12, roofAt(-2.32) + 0.12, -2.32, kit.gunmetal, "y");
  for (const [x, z] of ANTENNA_FEET) {
    d.turn([[0, 0.09], [0.03, 0.085], [0.05, 0.05], [0.17, 0.038], [0.175, 0]], [x, roofAt(z) - 0.01, z], "y", kit.gunmetal, 12);
  }
}

/** The main gun, in its own frame: the trunnion at the origin, the bore along +z. */
export function drawGun(d: Drawing, kit: TankKit): void {
  d.cyl(0.42, SLOT * 2 - 0.05, 0, 0, 0, kit.dark, "x");
  d.slab([[-0.08, -0.2], [0.5, -0.2], [0.86, -0.13], [0.86, 0.13], [0.46, 0.3], [-0.08, 0.38]], SLOT * 2 - 0.09, 0.02, 0, kit.armor);
  both((s) => {
    d.bolt([s * 0.2, 0.2, 0.7], [0, 0.92, 0.39], kit.fitting, 0.05);
    d.bolt([s * 0.2, 0.32, 0.3], [0, 0.99, 0.14], kit.fitting, 0.05);
  });
  // The coaxial gun's port, to the left of the bore.
  d.cyl(0.075, 0.05, -0.2, 0.02, 0.87, kit.dark, "z");

  // The sleeve in lengths, each a hair less than the last, with a clamp at every
  // joint; the evacuator's swelling a metre out; and an open bore at the end of it.
  const E = BARREL_END;
  d.turn([[0.8, 0.2], [0.93, 0.19], [0.98, 0.145], [1.12, 0.14], [1.24, 0.17], [1.68, 0.17], [1.82, 0.115], [2.7, 0.11], [E - 0.2, 0.094]], [0, 0, 0], "z", kit.armor, 18);
  for (const [z, r] of [[1.2, 0.166], [1.7, 0.166], [2.62, 0.121], [3.4, 0.114], [4.16, 0.108]] as const) {
    d.turn([[z - 0.022, r - 0.02], [z - 0.022, r], [z + 0.022, r], [z + 0.022, r - 0.02]], [0, 0, 0], "z", kit.fitting, 18);
  }
  d.turn([[E - 0.2, 0.08], [E - 0.2, 0.106], [E - 0.01, 0.106], [E, 0.098], [E, 0.062]], [0, 0, 0], "z", kit.gunmetal, 18);
  d.turn([[E, 0.063], [E - 0.35, 0.06], [E - 0.35, 0]], [0, 0, 0], "z", kit.dark, 14);
  // The collimator a gunner checks his barrel's droop by.
  d.box(0.06, 0.05, 0.09, 0, 0.128, E - 0.1, kit.gunmetal);
  d.box(0.03, 0.02, 0.012, 0, 0.134, E - 0.15, kit.dark);
}

/** The arm the machine gun swings on: a carriage on the ring, off its middle, so a gun laid abeam is seen to be. */
export function drawMgRing(d: Drawing, kit: TankKit): void {
  // The top of the ring, in the mount's frame.
  const rail = roofAt(TANK_FRAME.mgMountAt[2]) + 0.11 - TANK_FRAME.mgMountAt[1];
  d.turn([[rail - 0.012, 0.35], [rail - 0.012, 0.415], [rail + 0.026, 0.415], [rail + 0.026, 0.35]], [0, 0, 0], "y", kit.gunmetal, 22);
  d.box(0.2, 0.07, 0.1, 0, rail + 0.04, 0.38, kit.fitting);
  both((s) => d.rod([s * 0.07, rail + 0.05, 0.38], [s * 0.045, 0.06, 0.2], 0.04, kit.fitting, 6));
  d.box(0.16, 0.05, 0.1, 0, 0.045, 0.18, kit.fitting);
  d.cyl(0.05, 0.2, 0, 0.1, 0.17, kit.gunmetal, "x");
}

/** The machine gun in its own frame, its bore along +z: a slotted jacket, a belt, and two grips. */
export function drawMg(d: Drawing, kit: TankKit): void {
  d.slab([[-0.32, -0.04], [0.26, -0.05], [0.26, 0.07], [-0.1, 0.085], [-0.32, 0.06]], 0.085, 0.01, 0, kit.gunmetal);
  d.box(0.1, 0.02, 0.24, 0, 0.088, -0.02, kit.fitting);
  // The jacket is a square tube cut with slots, the barrel inside it, a cone on the end.
  d.box(0.062, 0.066, 0.52, 0, 0.02, 0.51, kit.gunmetal);
  for (let i = 0; i < 6; i++) {
    both((s) => d.box(0.006, 0.026, 0.05, s * 0.032, 0.022, 0.31 + i * 0.08, kit.dark));
    d.box(0.026, 0.006, 0.05, 0, 0.054, 0.31 + i * 0.08, kit.dark);
  }
  d.cyl(0.036, 0.26, 0, 0.02, 0.88, kit.gunmetal, "z");
  d.cyl(0.036, 0.09, 0, 0.02, 1.0, kit.gunmetal, "z", 0.066);
  d.box(0.012, 0.05, 0.02, 0, 0.075, 0.74, kit.gunmetal);
  // The box on its left and the belt over into the tray.
  d.box(0.13, 0.19, 0.24, -0.15, -0.06, 0.02, kit.fitting);
  d.box(0.14, 0.018, 0.25, -0.15, 0.04, 0.02, kit.gunmetal);
  for (let i = 0; i < 5; i++) d.rod([-0.15 + i * 0.026, 0.055 + Math.sin((i / 4) * Math.PI) * 0.03, -0.01], [-0.15 + i * 0.026, 0.055 + Math.sin((i / 4) * Math.PI) * 0.03, 0.06], 0.017, kit.link, 5);
  both((s) => d.rod([s * 0.06, -0.05, -0.36], [s * 0.066, 0.07, -0.37], 0.034, kit.rubber, 6));
  d.box(0.16, 0.03, 0.04, 0, 0.01, -0.335, kit.gunmetal);
}
