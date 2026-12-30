/**
 * trackLoop.ts — A tracked vehicle's BELT: the closed path a track takes round
 * its wheels, cut into whole links, and a link's parts laid at every place on it.
 * Owns: `trackLoop` and `beltPart`.
 * Invariants: **a belt runs by every link moving to where the next one was**, so
 * a corner carries the way from its place to the same corner of the next link
 * (`HullDrive`'s `step`) and the vertex stage goes a share of that way
 * (`render/hullProgram.ts`). On a straight that is exact; round a wheel it is the
 * chord, under a centimetre off the arc at these sizes. Every link is therefore
 * the SAME link, its marks included (`marks`, in its own frame), or it would
 * change as it passed.
 * Never: knows a vehicle's speed; draws.
 */
import { GeometryBuffer } from "../geometry/buffer";
import { Part } from "../world/parts";
import type { HullDrive, Shape } from "./vehicleRig";

/** A wheel a belt goes round: its axle, and how far out from it the PIN line runs. */
export interface BeltWheel {
  readonly y: number;
  readonly z: number;
  readonly r: number;
}

/** A place on the loop: a pin, and the pin after it. */
interface Link {
  readonly y: number;
  readonly z: number;
  /** The way to the next pin, and square out of the loop. */
  readonly along: readonly [y: number, z: number];
  readonly out: readonly [y: number, z: number];
}

export interface TrackLoop {
  readonly links: readonly Link[];
  /** Metres from a pin to the next. */
  readonly pitch: number;
}

/**
 * The loop drawn tight round `wheels`, in the order the belt meets them as the
 * vehicle goes FORWARD: back along the ground, up over the rear, forward along
 * the top and down over the front. Its pitch is the nearest to `pitch` that goes
 * round a whole number of times.
 */
export function trackLoop(wheels: readonly BeltWheel[], pitch: number): TrackLoop {
  const n = wheels.length;
  // The angle, from +z toward +y, at which the belt leaves each wheel for the next.
  const leave = wheels.map((a, i) => {
    const b = wheels[(i + 1) % n];
    const [dy, dz] = [b.y - a.y, b.z - a.z];
    // Outside the loop is to the LEFT of the way the belt goes, seen with +z right
    // and +y up: under the vehicle it goes back, and outside is down.
    return Math.atan2(dy, dz) + Math.acos((a.r - b.r) / Math.hypot(dy, dz));
  });
  const points: [number, number][] = [];
  const FINE = 0.004;
  for (let i = 0; i < n; i++) {
    const w = wheels[i];
    const from = leave[(i + n - 1) % n];
    // The belt turns one way only, so it goes round each wheel by less than a turn.
    const sweep = (((from - leave[i]) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const steps = Math.max(1, Math.ceil((sweep * w.r) / FINE));
    for (let k = 0; k <= steps; k++) {
      const a = from - (sweep * k) / steps;
      points.push([w.y + Math.sin(a) * w.r, w.z + Math.cos(a) * w.r]);
    }
  }
  const run = [0];
  for (let i = 1; i <= points.length; i++) {
    const [a, b] = [points[i - 1], points[i % points.length]];
    run.push(run[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = run[points.length];
  const count = Math.round(length / pitch);
  const at = (s: number): [number, number] => {
    let i = 1;
    while (run[i] < s) i++;
    const f = (s - run[i - 1]) / Math.max(1e-9, run[i] - run[i - 1]);
    const [a, b] = [points[i - 1], points[i % points.length]];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  const pins = Array.from({ length: count }, (_, i) => at((i / count) * length));
  return {
    pitch: length / count,
    links: pins.map(([y, z], i) => {
      const [y1, z1] = pins[(i + 1) % count];
      const d = Math.hypot(y1 - y, z1 - z);
      const along = [(y1 - y) / d, (z1 - z) / d] as const;
      return { y, z, along, out: [along[1], -along[0]] as const };
    }),
  };
}

/** One box of a link, in its own frame: across the belt, out of the loop, along it from the pin. */
export interface LinkBox {
  readonly size: readonly [across: number, out: number, along: number];
  readonly at: readonly [across: number, out: number, along: number];
  /** How much of its breadth and length its outer end has: 1 is a box, less a tooth. */
  readonly taper?: number;
}

/** `boxes` on every link of `loop`, `x` across the vehicle, as one part that runs. */
export function beltPart(loop: TrackLoop, x: number, boxes: readonly LinkBox[], color: string): Shape {
  let made: { part: Part; drive: HullDrive } | null = null;
  const make = (): { part: Part; drive: HullDrive } => (made ??= layLinks(loop, x, boxes));
  return [() => make().part, color, () => make().drive];
}

function layLinks(loop: TrackLoop, x: number, boxes: readonly LinkBox[]): { part: Part; drive: HullDrive } {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const step: number[] = [];
  const marks: number[] = [];
  const count = loop.links.length;
  // A box's six faces: which way each looks, and the two ways across it.
  const FACES = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]],
  ] as const;
  loop.links.forEach((link, i) => {
    const next = loop.links[(i + 1) % count];
    const place = (l: Link, p: readonly number[]): [number, number, number] => [
      x + p[0],
      l.y + l.out[0] * p[1] + l.along[0] * p[2],
      l.z + l.out[1] * p[1] + l.along[1] * p[2],
    ];
    for (const { size, at, taper = 1 } of boxes) {
      for (const [n, u, v] of FACES) {
        const base = positions.length / 3;
        const facing = [n[0], link.out[0] * n[1] + link.along[0] * n[2], link.out[1] * n[1] + link.along[1] * n[2]];
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const unit = [0, 1, 2].map((k) => n[k] + u[k] * a + v[k] * b);
          // A tooth narrows toward the end that stands furthest from the pins.
          const narrow = unit[1] * Math.sign(at[1] || 1) > 0 ? taper : 1;
          const p = [
            at[0] + (unit[0] * size[0] * narrow) / 2,
            at[1] + (unit[1] * size[1]) / 2,
            at[2] + (unit[2] * size[2] * narrow) / 2,
          ];
          const here = place(link, p);
          const there = place(next, p);
          positions.push(...here);
          normals.push(...facing);
          uvs.push(0, 0);
          step.push(there[0] - here[0], there[1] - here[1], there[2] - here[2]);
          marks.push(n[0] !== 0 ? p[2] : p[0], n[1] !== 0 ? p[2] : p[1]);
        }
        const P = (k: number): number[] => positions.slice((base + k) * 3, (base + k) * 3 + 3);
        const [a, b, c] = [P(0), P(1), P(2)];
        const [e, f] = [a.map((q, k) => q - b[k]), c.map((q, k) => q - b[k])];
        const cross = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
        const wound = cross[0] * facing[0] + cross[1] * facing[1] + cross[2] * facing[2] > 0;
        indices.push(...(wound ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => base + k));
      }
    }
  });
  return { part: new Part("belt", new GeometryBuffer({ positions, normals, uvs, indices })), drive: { belt: { step, marks } } };
}
