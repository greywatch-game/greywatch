/**
 * kit/mining/tramway.ts — buildTramway: buckets of ore on a rope from the mine to the mill.
 * Part of the mining set: follows the contract in kit/core.ts.
 *
 * `path` is its line, in local metres: the station it leaves, its trestles, and the frame on the
 * mill's roof it comes to; `height` is how far over local zero that last one's rope is. Each
 * trestle is cut to the ground under it, so the rope runs straight between the ends however
 * the hill falls, and hangs in a sag between.
 *
 * What it is FOR: the line a stranger follows from one flag to the next. Its trestles' legs are
 * its only colliders and its buckets hang over every head.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildCtx, type BuildParams, type Structure, type V3, log, ALLOY, BASALT_PALE, IRON, RUST, SLAG, TIMBER } from "../core";
import { type Boarding, SNOW, bar, boarding, handOver } from "./boards";

/** The rope over local zero at the station, and its two sides' distance from the line. */
export const TRAM_ROPE = 7.9;
const GAUGE = 1.5;

export function buildTramway(mats: CelMaterialFactory, p: BuildParams = {}, ctx?: BuildCtx): Structure {
  const b = new Build(mats, "tramway");
  const m = boarding(mulberry32(431), TIMBER);
  const line = p.path ?? [[0, 0], [0, -30], [0, -60]];
  const end = p.height ?? TRAM_ROPE;
  const ground = (lx: number, lz: number): number => {
    if (!ctx) return 0;
    const cos = Math.cos(ctx.rotY);
    const sin = Math.sin(ctx.rotY);
    return ctx.terrain.surfaceAt(ctx.x + lx * cos + lz * sin, ctx.z - lx * sin + lz * cos) - ctx.y;
  };
  const [first, last] = [line[0], line[line.length - 1]];
  const span = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const [ux, uz] = [(last[0] - first[0]) / span, (last[1] - first[1]) / span];
  const yaw = Math.atan2(ux, uz);
  const far = (q: readonly [number, number]): number => ((q[0] - first[0]) * ux + (q[1] - first[1]) * uz) / span;
  const rope = (k: number): number => TRAM_ROPE + (end - TRAM_ROPE) * k;
  const side = (x: number, y: number, z: number, s: number): V3 => [x + uz * s, y, z - ux * s];

  line.forEach((q, i) => {
    const y = rope(far(q));
    const [x, z] = q;
    if (i > 0 && i + 1 < line.length) {
      for (const s of [-1, 1]) {
        for (const c of [-1, 1]) {
          const at = side(x + ux * c * 1.1, 0, z + uz * c * 1.1, s * 1.35);
          const g = ground(at[0], at[2]) - 0.3;
          b.block({ w: 0.34, h: y - 0.6 - g, d: 0.34, x: at[0], y: (y - 0.6 + g) / 2, z: at[2], rotY: yaw });
          m.shell.sb.box(0.34, y - 0.6 - g, 0.34, at[0], (y - 0.6 + g) / 2, at[2], TIMBER, { y: yaw });
          m.shell.sb.box(0.7, 0.8, 0.7, at[0], g + 0.25, at[2], BASALT_PALE, { y: yaw });
          m.shell.sb.box(0.42, 0.16, 0.42, at[0], g + 1.1, at[2], IRON, { y: yaw });
          m.shell.sb.box(1.3, 0.2, 1.1, at[0], g + 0.34, at[2], SNOW, { y: yaw + 0.5 });
        }
        const [a, c] = [side(x - ux * 1.1, 0, z - uz * 1.1, s * 1.35), side(x + ux * 1.1, 0, z + uz * 1.1, s * 1.35)];
        const low = Math.max(ground(a[0], a[2]), ground(c[0], c[2])) + 2.6;
        for (let v = low; v + 2 < y; v += 2.4) {
          bar(m, [a[0], v, a[2]], [c[0], Math.min(v + 2.2, y - 0.7), c[2]], 0.14, TIMBER);
          bar(m, [c[0], v, c[2]], [a[0], Math.min(v + 2.2, y - 0.7), a[2]], 0.14, TIMBER);
          bar(m, [a[0], v, a[2]], [c[0], v, c[2]], 0.16, TIMBER);
          const [p2, q2] = [side(x + ux * s * 1.1, v, z + uz * s * 1.1, -1.35), side(x + ux * s * 1.1, v, z + uz * s * 1.1, 1.35)];
          bar(m, p2, q2, 0.16, TIMBER);
          bar(m, p2, [q2[0], Math.min(v + 2.2, y - 0.7), q2[2]], 0.12, TIMBER);
        }
      }
    }
    if (i) {
      if (i + 1 < line.length) b.sound("creak", x, y, z);
      // The head: a beam across, with a saddle for each rope.
      const [l, r] = [side(x, y - 0.35, z, -2.2), side(x, y - 0.35, z, 2.2)];
      bar(m, l, r, 0.3, TIMBER, 0.4);
      for (const s of [-1, 1]) {
        const at = side(x, y - 0.08, z, s * GAUGE);
        m.shell.sb.box(0.2, 0.26, 1.1, at[0], at[1], at[2], IRON, { y: yaw });
        for (const e of [-0.4, 0.4]) m.shell.sb.box(0.12, 0.3, 0.3, at[0] + ux * e, at[1] - 0.66, at[2] + uz * e, ALLOY, { y: yaw });
      }
    }
  });
  // The far end stands on the roof it feeds.
  for (const s of [-1, 1]) {
    const top = side(last[0], end - 0.5, last[1], s * 2);
    bar(m, top, [top[0], end - 4, top[2]], 0.3, TIMBER);
    bar(m, top, [top[0] + ux * 3, end - 4, top[2] + uz * 3], 0.24, TIMBER);
  }
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, c] = [line[i], line[i + 1]];
    const [ka, kc] = [far(a), far(c)];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const at = (k: number, s: number, drop = 0): V3 => side(a[0] + (c[0] - a[0]) * k, rope(ka + (kc - ka) * k) - 4 * 0.022 * len * k * (1 - k) - drop, a[1] + (c[1] - a[1]) * k, s);
    for (const s of [-GAUGE, GAUGE]) {
      const n = 10;
      for (let k = 0; k < n; k++) {
        bar(m, at(k / n, s), at((k + 1) / n, s), 0.06, IRON);
        bar(m, at(k / n, s, 0.75), at((k + 1) / n, s, 0.75), 0.035, IRON);
      }
      const buckets = Math.max(1, Math.round(len / 14));
      for (let k = 0; k < buckets; k++) {
        const v = at((k + (s > 0 ? 0.3 : 0.75)) / buckets, s);
        bucket(m, v, ux, uz, s > 0);
      }
    }
  }
  handOver(m, b);
  return b;
}

/** A bucket on its hanger: two wheels on the rope, a bowed arm, and a tub that tips, full on the way down. */
function bucket(m: Boarding, v: V3, ux: number, uz: number, full: boolean): void {
  const at = (along: number, out: number, y: number): V3 => [v[0] + ux * along + uz * out, v[1] + y, v[2] + uz * along - ux * out];
  for (const e of [-0.28, 0.28]) log(m.shell.m(IRON), at(e, -0.05, 0.14), at(e, 0.05, 0.14), 0.15, 8);
  bar(m, at(-0.4, 0, 0.16), at(0.4, 0, 0.16), 0.08, IRON);
  bar(m, at(0, 0, 0.14), at(0, 0.32, -0.4), 0.07, IRON);
  bar(m, at(0, 0.32, -0.4), at(0, 0, -0.95), 0.07, IRON);
  bar(m, at(-0.8, 0, -0.95), at(0.8, 0, -0.95), 0.08, IRON);
  for (const e of [-0.8, 0.8]) bar(m, at(e, 0, -0.95), at(e, 0, -1.7), 0.07, IRON);
  const skin = m.shell.m(RUST);
  const ring = [[0.72, 0.52, -1.35], [0.66, 0.46, -1.8], [0.46, 0.26, -2.2]] as const;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [[a0, c0, y0], [a1, c1, y1]] = [ring[i], ring[i + 1]];
    for (const s of [-1, 1]) {
      skin.quad(at(-a0, s * c0, y0), at(a0, s * c0, y0), at(a1, s * c1, y1), at(-a1, s * c1, y1), [uz * s, -0.3, -ux * s]);
      skin.quad(at(s * a0, -c0, y0), at(s * a0, c0, y0), at(s * a1, c1, y1), at(s * a1, -c1, y1), [ux * s, -0.3, uz * s]);
    }
  }
  const [a, c, y] = ring[2];
  skin.quad(at(-a, -c, y), at(a, -c, y), at(a, c, y), at(-a, c, y), [0, -1, 0]);
  for (const s of [-1, 1]) {
    bar(m, at(-0.74, s * 0.52, -1.34), at(0.74, s * 0.52, -1.34), 0.07, IRON);
    bar(m, at(s * 0.74, -0.52, -1.34), at(s * 0.74, 0.52, -1.34), 0.07, IRON);
  }
  m.shell.sb.box(1.3, 0.1, 0.9, ...at(0, 0, full ? -1.42 : -1.6), full ? SLAG : SNOW, { y: Math.atan2(ux, uz) + Math.PI / 2 });
  if (full) for (let i = 0; i < 7; i++) m.shell.sb.box(0.3, 0.24, 0.28, ...at((m.rnd() - 0.5) * 1, (m.rnd() - 0.5) * 0.6, -1.3), SLAG, { x: m.rnd() * 3, y: m.rnd() * 3 });
}
