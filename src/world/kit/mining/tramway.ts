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
 *
 * It is a ROUGH.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildCtx, type BuildParams, type Structure, type V3, IRON, RUST, TIMBER } from "../core";
import { SNOW, bar, boarding, handOver } from "./boards";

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
        }
        const [a, c] = [side(x - ux * 1.1, 0, z - uz * 1.1, s * 1.35), side(x + ux * 1.1, 0, z + uz * 1.1, s * 1.35)];
        const low = Math.max(ground(a[0], a[2]), ground(c[0], c[2])) + 2.6;
        for (let v = low; v + 2 < y; v += 2.4) {
          bar(m, [a[0], v, a[2]], [c[0], Math.min(v + 2.2, y - 0.7), c[2]], 0.14, TIMBER);
          bar(m, [a[0], v, a[2]], [c[0], v, c[2]], 0.16, TIMBER);
        }
      }
    }
    if (i) {
      // The head: a beam across, with a saddle for each rope.
      const [l, r] = [side(x, y - 0.35, z, -2.2), side(x, y - 0.35, z, 2.2)];
      bar(m, l, r, 0.3, TIMBER, 0.4);
      for (const s of [-1, 1]) {
        const at = side(x, y - 0.08, z, s * GAUGE);
        m.shell.sb.box(0.2, 0.26, 1.1, at[0], at[1], at[2], IRON, { y: yaw });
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
        m.shell.sb.box(0.1, 1.5, 0.1, v[0], v[1] - 0.7, v[2], IRON);
        m.shell.sb.box(1, 0.85, 1.35, v[0], v[1] - 1.75, v[2], RUST, { y: yaw });
        m.shell.sb.box(0.86, 0.1, 1.2, v[0], v[1] - 1.3, v[2], s > 0 ? IRON : SNOW, { y: yaw });
      }
    }
  }
  handOver(m, b);
  return b;
}
