/**
 * handMesh.ts — A gloved HAND as a surface: a palm with the ball of the thumb
 * and the heel in it, four tapered fingers webbed at their roots and a thumb,
 * bound to `handSkeleton.ts`' joints, and the padded panels sewn on its back.
 * Owns: the hand's SHAPE (`depthIn`, how far a point is off its skin), its
 * binding (`bindAt`), the two paints it is drawn in, and `handMesh`, one hand
 * of either side at a given fineness, built once.
 * Invariants:
 * - The skin is ONE sheet: it is where a field of blended bones crosses zero,
 *   walked into triangles on a grid of `cell` metres. So a finger grows out of
 *   the palm, webbed, rather than standing in it, and there is no seam to open
 *   when it bends.
 * - It is authored in the OPEN hand, its fingers far enough apart that the
 *   grid can tell them apart, and closed by its joints alone.
 * - A vertex lies in its own joint's frame (`Bind`), which in the open hand is
 *   only an offset; its joint's origin puts it back (`OPEN_JOINTS`).
 * - A panel is a `slab` stood on the skin and bound where the skin under it is,
 *   so it bends with the finger it is on.
 * - A left hand is the right one mirrored, its triangles turned over.
 * Never: poses a hand, or knows what one is closed on.
 * Contract: `docs/weapons.md`, "The hand".
 */
import { Vector3 } from "../math";
import { FigureMesh, ramp, rigid, type Bind, type HandSheet, type PartLook } from "./figure";
import {
  FINGER_BONES,
  FINGER_GIRTH,
  FINGER_SPREAD,
  HAND_JOINTS,
  HandJoint,
  KNUCKLES,
  OPEN_JOINTS,
  THUMB,
} from "./handSkeleton";

/** The two paints, as slots of a `FigureMesh`: the leather, and the pads sewn on it. */
export const GLOVE_SLOT = 1;
export const PAD_SLOT = 2;

/** One side's hand in one paint: arrays in the joints' frames, `uvs2` its slot and its packed binding. */
export interface HandArrays {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly normals: Float32Array<ArrayBuffer>;
  readonly uvs: Float32Array<ArrayBuffer>;
  readonly uvs2: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
}

export interface HandDrawing {
  readonly glove: HandArrays;
  readonly pads: HandArrays;
}

/** A bone with flesh on it: a cone between two balls, as the numbers its distance is worked out from. */
interface Cone {
  readonly a: readonly number[];
  readonly ba: readonly number[];
  readonly r1: number;
  readonly r2: number;
  readonly l2: number;
  readonly a2: number;
  readonly il2: number;
}

type P3 = readonly number[];

function cone(a: P3, b: P3, r1: number, r2: number): Cone {
  const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l2 = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2;
  return { a, ba, r1, r2, l2, a2: l2 - (r1 - r2) ** 2, il2: 1 / l2 };
}

/** How far (x, y, z) is off a cone's skin, negative inside it (Quilez's round cone). */
function off(c: Cone, x: number, y: number, z: number): number {
  const px = x - c.a[0];
  const py = y - c.a[1];
  const pz = z - c.a[2];
  const bx = c.ba[0];
  const by = c.ba[1];
  const bz = c.ba[2];
  const rr = c.r1 - c.r2;
  const along = px * bx + py * by + pz * bz;
  const past = along - c.l2;
  const qx = px * c.l2 - bx * along;
  const qy = py * c.l2 - by * along;
  const qz = pz * c.l2 - bz * along;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = along * along * c.l2;
  const z2 = past * past * c.l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(past) * c.a2 * z2 > k) return Math.sqrt(x2 + z2) * c.il2 - c.r2;
  if (Math.sign(along) * c.a2 * y2 < k) return Math.sqrt(x2 + y2) * c.il2 - c.r1;
  return (Math.sqrt(x2 * c.a2 * c.il2) + along * rr) * c.il2 - c.r1;
}

/** The smaller of two distances, the corner between them filled over `k` metres. */
function blend(a: number, b: number, k: number): number {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** A finger's own way in the open hand. */
const LIES: readonly P3[] = FINGER_SPREAD.map((s) => [-Math.sin(s), Math.cos(s), 0]);

const at = (o: P3, d: P3, s: number): number[] => [o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s];

/** Each finger's three bones, tapering evenly: a kink in the profile is a tooth in the edge of every band of light on it. */
const FINGERS: readonly (readonly Cone[])[] = KNUCKLES.map((k, f) => {
  const [l0, l1, l2] = FINGER_BONES[f];
  const g = FINGER_GIRTH[f];
  const p = (s: number): number[] => at(k, LIES[f], s);
  return [
    cone(p(0), p(l0), g[0], g[1]),
    cone(p(l0), p(l0 + l1), g[1], g[2]),
    cone(p(l0 + l1), p(l0 + l1 + l2), g[2], g[3]),
  ];
});

const THUMB_BONES: readonly Cone[] = (() => {
  const [l0, l1, l2] = THUMB.bones;
  const g = THUMB.girth;
  const p = (s: number): number[] => at(THUMB.root, THUMB.along, s);
  return [
    cone(p(0), p(l0), g[0], g[1]),
    cone(p(l0), p(l0 + l1), g[1], g[2]),
    cone(p(l0 + l1), p(l0 + l1 + l2), g[2], g[3]),
  ];
})();

/** The hand between the wrist and the knuckles: its four long bones, its heel, and the wrist. */
const PALM: readonly (readonly [Cone, number])[] = [
  ...KNUCKLES.map((k, f): [Cone, number] => [
    cone([[-0.013, -0.004, 0.006, 0.015][f], 0.014, [0, -0.001, 0, 0.002][f]], [k[0], k[1] - 0.004, k[2] + 0.001], 0.0145, [0.0125, 0.0128, 0.0122, 0.0112][f]),
    0.01,
  ]),
  // The heel under the little finger, and the flesh under the knuckles.
  [cone([0.0185, 0.018, 0.0075], [0.0285, 0.058, 0.0065], 0.0145, 0.0115), 0.012],
  [cone([-0.02, 0.079, 0.0055], [0.027, 0.07, 0.0065], 0.0098, 0.0092), 0.01],
  // The wrist: broader than it is deep.
  [cone([-0.0105, -0.06, -0.0005], [-0.0095, 0.012, 0.0005], 0.0195, 0.0168), 0.016],
  [cone([0.0105, -0.06, -0.0005], [0.0105, 0.012, 0.0005], 0.0195, 0.0168), 0.016],
];

/** Each finger as one cone round it, and the thumb: no nearer than its bones are, for a point well off them. */
const FINGER_HULL: readonly Cone[] = KNUCKLES.map((k, f) => {
  const g = FINGER_GIRTH[f];
  return cone(k, at(k, LIES[f], FINGER_BONES[f][0] + FINGER_BONES[f][1] + FINGER_BONES[f][2]), g[0], g[3] + 0.0005);
});
const THUMB_HULL = cone(THUMB.root, at(THUMB.root, THUMB.along, THUMB.bones[0] + THUMB.bones[1] + THUMB.bones[2]), THUMB.girth[0], THUMB.girth[3] + 0.0005);
/** Past this the hull's answer stands for the bones': further than any fillet reaches. */
const AFAR = 0.024;

/**
 * The FLESH between the thumb and the hand, which is most of what says a palm
 * is a palm: the ball of the thumb, standing out of it, and the web, a sheet
 * from the thumb's long bone to the first finger's whose free edge hangs in a
 * curve from joint to knuckle. Without them an opened thumb is a stick on the
 * edge of a plate, and a hand seen from its palm reads as the other hand's back.
 */
const FLESH: readonly (readonly [Cone, number])[] = (() => {
  const thumb = (s: number): number[] => at(THUMB.root, THUMB.along, s);
  // Each strand: up the thumb, its middle, on the first finger's long bone; and how thick at each.
  const strands: readonly (readonly [P3, P3, P3, number, number, number])[] = [
    [thumb(0.024), [-0.0245, 0.0385, 0.0125], [-0.019, 0.052, 0.001], 0.0125, 0.0115, 0.0115],
    [thumb(0.036), [-0.0288, 0.0485, 0.0172], [-0.0225, 0.068, 0.001], 0.0105, 0.0088, 0.0105],
    [thumb(0.047), [-0.0316, 0.0555, 0.0212], [-0.0255, 0.0815, 0.0015], 0.0095, 0.0066, 0.0095],
  ];
  return [
    [cone([-0.0095, 0.0175, 0.0125], [-0.0338, 0.0392, 0.041], 0.0172, 0.0145), 0.014] as const,
    ...strands.flatMap(([a, m, b, ra, rm, rb]) => [[cone(a, m, ra, rm), 0.01] as const, [cone(m, b, rm, rb), 0.01] as const]),
  ];
})();
/** Further off the thumb than this, whatever of the flesh is near is inside the palm. */
const NO_FLESH = 0.05;

/** How far a point is off the glove's skin, negative inside it. */
export function depthIn(x: number, y: number, z: number): number {
  let d = 1;
  if (y < 0.13) for (let i = 0; i < PALM.length; i++) d = blend(d, off(PALM[i][0], x, y, z), PALM[i][1]);
  else d = y - 0.105;
  let t = off(THUMB_HULL, x, y, z);
  const fleshy = t < NO_FLESH;
  if (t < AFAR) {
    t = 1;
    for (let i = 0; i < THUMB_BONES.length; i++) t = blend(t, off(THUMB_BONES[i], x, y, z), 0.004);
  }
  d = blend(d, t, 0.02);
  if (fleshy) for (let i = 0; i < FLESH.length; i++) d = blend(d, off(FLESH[i][0], x, y, z), FLESH[i][1]);
  if (y > 0.05) {
    let f = 1;
    for (let i = 0; i < 4; i++) {
      let one = off(FINGER_HULL[i], x, y, z);
      if (one < AFAR * 0.5) {
        one = 1;
        for (let b = 0; b < 3; b++) one = blend(one, off(FINGERS[i][b], x, y, z), 0.003);
      }
      f = Math.min(f, one);
    }
    d = blend(d, f, 0.008);
  }
  return d;
}

/** Which way the skin faces there: the field's slope, off four corners of a tetrahedron. */
function facing(x: number, y: number, z: number): [number, number, number] {
  const e = 0.0006;
  const a = depthIn(x + e, y - e, z - e);
  const b = depthIn(x - e, y - e, z + e);
  const c = depthIn(x - e, y + e, z - e);
  const d = depthIn(x + e, y + e, z + e);
  const gx = a - b - c + d;
  const gy = -a - b + c + d;
  const gz = -a + b - c + d;
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}

/**
 * What carries a point of the open hand: the joint nearest along its bone and
 * the one before it, by how far past the joint it is. Between two fingers the
 * skin is the palm's further up, which is the web.
 */
export function bindAt(p: { x: number; y: number; z: number }): Bind {
  const palm = HandJoint.palm;
  // The thumb: whose the ball of the hand is goes by which bone is nearer.
  const [tx, ty, tz] = THUMB.along;
  const qx = p.x - THUMB.root[0];
  const qy = p.y - THUMB.root[1];
  const qz = p.z - THUMB.root[2];
  const s = qx * tx + qy * ty + qz * tz;
  const [l0, l1] = THUMB.bones;
  let toThumb = Infinity;
  for (const c of THUMB_BONES) toThumb = Math.min(toThumb, off(c, p.x, p.y, p.z));
  let toHand = Infinity;
  for (let i = 0; i < 6; i++) toHand = Math.min(toHand, off(PALM[i][0], p.x, p.y, p.z));

  let finger = -1;
  let near = Infinity;
  let next = Infinity;
  let along = 0;
  for (let f = 0; f < 4; f++) {
    const k = KNUCKLES[f];
    const [dx, dy] = LIES[f];
    const t = (p.x - k[0]) * dx + (p.y - k[1]) * dy;
    let d = Infinity;
    for (const c of FINGERS[f]) d = Math.min(d, off(c, p.x, p.y, p.z));
    if (d < near) {
      next = near;
      near = d;
      finger = f;
      along = t;
    } else if (d < next) next = d;
  }

  // How far across from the thumb to the hand the skin is, 0 on the thumb: the
  // web is carried by both, all the way over, or it folds along one line when
  // the thumb opens.
  const toPalm = Math.max(0, Math.min(toHand, near)) + 0.004;
  const across = (Math.max(0, toThumb) + 0.004) / (Math.max(0, toThumb) + 0.004 + toPalm);
  const own = ramp(0.88, 0.2, across) * ramp(-0.014, 0.034, s);
  const web = 0.013 * ramp(0.009, 0.001, next - near);
  const lifted = finger >= 0 && near < toHand + 0.012 ? ramp(-0.013 + web, 0.013 + web, along) : 0;
  if (own > lifted) {
    const t0 = HandJoint.thumb;
    if (across < 0.32) {
      if (s > l0 + l1 * 0.5) return { joint: t0 + 2, to: t0 + 1, w: 1 - ramp(l0 + l1 - 0.009, l0 + l1 + 0.009, s) };
      if (s > l0 * 0.72) return { joint: t0 + 1, to: t0, w: 1 - ramp(l0 - 0.012, l0 + 0.012, s) };
    }
    return { joint: t0, to: palm, w: 1 - own * (1 - lifted) };
  }
  if (finger >= 0 && along > -0.02 && near < toHand + 0.012) {
    const j = HandJoint.finger + finger * 3;
    const [f0, f1] = FINGER_BONES[finger];
    if (along > f0 + f1 * 0.5) return { joint: j + 2, to: j + 1, w: 1 - ramp(f0 + f1 - 0.0065, f0 + f1 + 0.0065, along) };
    if (along > f0 * 0.55) return { joint: j + 1, to: j, w: 1 - ramp(f0 - 0.008, f0 + 0.008, along) };
    return { joint: j, to: palm, w: 1 - lifted };
  }
  return { joint: palm, to: HandJoint.forearm, w: ramp(0.013, -0.02, p.y) };
}

/** Where the grid is laid: past every fingertip, and down to where the cuff has the wrist. */
const LOW = [-0.086, -0.034, -0.026] as const;
const HIGH = [0.068, 0.206, 0.096] as const;

/**
 * The skin as triangles: the field walked on a grid of `cell` metres, a point
 * in every cell it crosses, drawn onto the skin and joined across every edge of
 * the grid that crosses it (Gibson's surface nets).
 */
function skin(cell: number): HandSheet {
  const n = LOW.map((lo, i) => Math.ceil((HIGH[i] - lo) / cell) + 1);
  const [nx, ny, nz] = n;
  const field = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  // A block of the grid that is nowhere near the skin is filled with its middle's
  // answer: the field is a distance, so it cannot cross in there.
  const B = 4;
  const clear = Math.sqrt(3) * (B / 2 + 0.5) * cell + 0.006;
  for (let k0 = 0; k0 < nz; k0 += B) {
    for (let j0 = 0; j0 < ny; j0 += B) {
      for (let i0 = 0; i0 < nx; i0 += B) {
        const half = (B - 1) / 2;
        const mid = depthIn(LOW[0] + (i0 + half) * cell, LOW[1] + (j0 + half) * cell, LOW[2] + (k0 + half) * cell);
        const far = Math.abs(mid) > clear;
        for (let k = k0; k < Math.min(nz, k0 + B); k++) {
          for (let j = j0; j < Math.min(ny, j0 + B); j++) {
            for (let i = i0; i < Math.min(nx, i0 + B); i++) {
              field[id(i, j, k)] = far ? mid : depthIn(LOW[0] + i * cell, LOW[1] + j * cell, LOW[2] + k * cell);
            }
          }
        }
      }
    }
  }

  const points: Vector3[] = [];
  const normals: Vector3[] = [];
  const spot = new Int32Array(nx * ny * nz).fill(-1);
  const v = new Float64Array(8);
  for (let k = 0; k + 1 < nz; k++) {
    for (let j = 0; j + 1 < ny; j++) {
      for (let i = 0; i + 1 < nx; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          v[c] = field[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))];
          if (v[c] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let [x, y, z, m] = [0, 0, 0, 0];
        for (let c = 0; c < 8; c++) {
          for (let b = 1; b < 8; b <<= 1) {
            const e = c | b;
            if (e === c || v[c] < 0 === v[e] < 0) continue;
            const t = v[c] / (v[c] - v[e]);
            x += (c & 1) + (b === 1 ? t : 0);
            y += ((c >> 1) & 1) + (b === 2 ? t : 0);
            z += (c >> 2) + (b === 4 ? t : 0);
            m++;
          }
        }
        x = LOW[0] + (i + x / m) * cell;
        y = LOW[1] + (j + y / m) * cell;
        z = LOW[2] + (k + z / m) * cell;
        // Onto the skin itself, along the slope of the cell's own corners.
        const gx = v[1] - v[0] + v[3] - v[2] + v[5] - v[4] + v[7] - v[6];
        const gy = v[2] - v[0] + v[3] - v[1] + v[6] - v[4] + v[7] - v[5];
        const gz = v[4] - v[0] + v[5] - v[1] + v[6] - v[2] + v[7] - v[3];
        const l = Math.hypot(gx, gy, gz) || 1;
        const d = Math.max(-cell, Math.min(cell, depthIn(x, y, z))) / l;
        x -= gx * d;
        y -= gy * d;
        z -= gz * d;
        spot[id(i, j, k)] = points.length;
        points.push(new Vector3(x, y, z));
        normals.push(new Vector3(...facing(x, y, z)));
      }
    }
  }

  const tris: [number, number, number][] = [];
  const quad = (a: number, b: number, c: number, d: number, turned: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // Split along the shorter diagonal, so a crease is not cut across.
    const short = Vector3.DistanceSquared(points[a], points[c]) <= Vector3.DistanceSquared(points[b], points[d]);
    const two: [number, number, number][] = short ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
    for (const [p, q, r] of two) tris.push(turned ? [p, r, q] : [p, q, r]);
  };
  for (let k = 1; k + 1 < nz; k++) {
    for (let j = 1; j + 1 < ny; j++) {
      for (let i = 1; i + 1 < nx; i++) {
        const here = field[id(i, j, k)] < 0;
        if (here !== field[id(i + 1, j, k)] < 0) {
          quad(spot[id(i, j - 1, k - 1)], spot[id(i, j, k - 1)], spot[id(i, j, k)], spot[id(i, j - 1, k)], here);
        }
        if (here !== field[id(i, j + 1, k)] < 0) {
          quad(spot[id(i - 1, j, k - 1)], spot[id(i - 1, j, k)], spot[id(i, j, k)], spot[id(i, j, k - 1)], here);
        }
        if (here !== field[id(i, j, k + 1)] < 0) {
          quad(spot[id(i - 1, j - 1, k)], spot[id(i, j - 1, k)], spot[id(i, j, k)], spot[id(i - 1, j, k)], here);
        }
      }
    }
  }
  return { points, normals, tris };
}

/** Where a line in from outside the hand meets its skin. */
function land(o: Vector3, d: Vector3): Vector3 {
  const p = o.clone();
  for (let i = 0; i < 40; i++) {
    const gap = depthIn(p.x, p.y, p.z);
    if (gap < 0.00005) break;
    p.addInPlace(d.scale(gap * 0.9));
  }
  return p;
}

interface PadSpec {
  /** Its middle, off the skin: the line in from here lands on it. */
  readonly o: P3;
  /** Its own up, and the way it looks. */
  readonly up: P3;
  readonly out: P3;
  readonly w: number;
  readonly h: number;
  readonly t: number;
  readonly round: number;
  readonly taper?: number;
  readonly puff?: number;
  /** How far its rows are bowed up in the middle. */
  readonly bow?: number;
  readonly nu: number;
  readonly nv: number;
}

/** A panel sewn on the skin. */
function pad(m: FigureMesh, look: PartLook, s: PadSpec): void {
  const out = new Vector3(...(s.out as [number, number, number])).normalize();
  const up0 = new Vector3(...(s.up as [number, number, number]));
  const up = up0.subtract(out.scale(Vector3.Dot(up0, out))).normalize();
  const side = Vector3.Cross(up, out);
  const o = new Vector3(...(s.o as [number, number, number])).add(out.scale(0.03));
  const down = out.scale(-1);
  m.slab(
    (u, w, k) => {
      const lift = (s.bow ?? 0) * (1 - (u / (s.w / 2)) ** 2);
      const p = land(o.add(side.scale(u)).add(up.scale(w + lift)), down);
      const n = facing(p.x, p.y, p.z);
      return new Vector3(p.x + n[0] * k, p.y + n[1] * k, p.z + n[2] * k);
    },
    look,
    {
      w: s.w, h: s.h, t: s.t, out, round: s.round, taper: s.taper, puff: s.puff,
      bevel: s.t * 0.55, sink: 0.0012, nu: s.nu, nv: s.nv,
    },
  );
}

/** Every panel: a guard over the knuckles, one on the back of each bone that shows, and the palm's. */
function pads(m: FigureMesh, look: PartLook, fine: boolean): void {
  const n = (k: number): number => (fine ? k : Math.max(1, Math.round(k / 2)));
  const back: P3 = [0, 0, -1];
  // The knuckles: a moulded guard, bowed as they are, stood on the long bones
  // behind them so that it keeps its shape when they close.
  pad(m, { ...look, bind: rigid(HandJoint.palm) }, {
    o: [0.004, 0.0745, 0], up: [-0.17, 1, 0], out: back,
    w: 0.071, h: 0.026, t: 0.0036, round: 0.009, puff: 0.0014, bow: 0.0065, nu: n(16), nv: n(6),
  });
  for (let f = 0; f < 4; f++) {
    const [l0, l1, l2] = FINGER_BONES[f];
    const g = FINGER_GIRTH[f];
    pad(m, look, {
      o: at(KNUCKLES[f], LIES[f], l0 * 0.62), up: LIES[f], out: back,
      w: g[1] * 1.46, h: l0 * 0.42, t: 0.002, round: 0.0035, taper: 0.88, nu: n(4), nv: n(5),
    });
    pad(m, look, {
      o: at(KNUCKLES[f], LIES[f], l0 + l1 * 0.52), up: LIES[f], out: back,
      w: g[2] * 1.4, h: l1 * 0.5, t: 0.0018, round: 0.003, taper: 0.9, nu: n(4), nv: n(3),
    });
    if (!fine) continue;
    // The grip sewn over each fingertip.
    pad(m, look, {
      o: at(KNUCKLES[f], LIES[f], l0 + l1 + l2 * 0.62), up: LIES[f], out: [0, 0, 1],
      w: g[3] * 1.35, h: l2 * 0.85, t: 0.0009, round: 0.004, taper: 0.85, nu: n(4), nv: n(4),
    });
  }
  const [l0, l1, l2] = THUMB.bones;
  const nail: P3 = THUMB.pad.map((v) => -v);
  pad(m, look, {
    o: at(THUMB.root, THUMB.along, l0 + l1 * 0.52), up: THUMB.along, out: nail,
    w: THUMB.girth[2] * 1.42, h: l1 * 0.56, t: 0.002, round: 0.004, taper: 0.9, nu: n(4), nv: n(5),
  });
  if (!fine) return;
  pad(m, look, {
    o: at(THUMB.root, THUMB.along, l0 + l1 + l2 * 0.5), up: THUMB.along, out: THUMB.pad,
    w: THUMB.girth[3] * 1.4, h: l2 * 0.95, t: 0.0009, round: 0.005, taper: 0.85, nu: 4, nv: 4,
  });
  // The palm's, over the heel and the ball of the thumb.
  pad(m, look, {
    o: [0.008, 0.045, 0.01], up: [0.12, 1, 0], out: [0, 0, 1],
    w: 0.046, h: 0.05, t: 0.0012, round: 0.012, taper: 1.1, nu: 8, nv: 8,
  });
}

function mirrored(h: HandArrays): HandArrays {
  const flip = (a: Float32Array): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(a);
    for (let i = 0; i < out.length; i += 3) out[i] = -out[i];
    return out;
  };
  const indices = new Uint32Array(h.indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    indices[i] = h.indices[i];
    indices[i + 1] = h.indices[i + 2];
    indices[i + 2] = h.indices[i + 1];
  }
  return { positions: flip(h.positions), normals: flip(h.normals), uvs: h.uvs, uvs2: h.uvs2, indices };
}

const built = new Map<string, HandDrawing>();

/** One hand, open, at `cell` metres to a triangle's side: the player's own is finer than a soldier's. */
export function handMesh(right: boolean, cell: number): HandDrawing {
  const key = `${right ? "R" : "L"}${cell}`;
  let made = built.get(key);
  if (made) return made;
  if (!right) {
    const own = handMesh(true, cell);
    made = { glove: mirrored(own.glove), pads: mirrored(own.pads) };
  } else {
    const origins = Array.from({ length: HAND_JOINTS }, (_, j) => Vector3.FromArray(OPEN_JOINTS, j * 3));
    const m = new FigureMesh(origins);
    m.given(skin(cell), { slot: GLOVE_SLOT, bind: bindAt });
    pads(m, { slot: PAD_SLOT, bind: bindAt }, cell < 0.005);
    const parts = m.bySlot(true);
    const take = (slot: number): HandArrays => {
      const b = parts.get(slot)!;
      return {
        positions: new Float32Array(b.positions),
        normals: new Float32Array(b.normals!),
        uvs: new Float32Array(b.uvs!),
        uvs2: new Float32Array(b.uvs2!),
        indices: new Uint32Array(b.indices),
      };
    };
    made = { glove: take(GLOVE_SLOT), pads: take(PAD_SLOT) };
  }
  built.set(key, made);
  return made;
}
