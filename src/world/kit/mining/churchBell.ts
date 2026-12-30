/**
 * kit/mining/churchBell.ts — buildChurchBell: the bell tower that stands apart from a wooden
 * church, a tarred skirt of boards on a stone foot with the bell hung open under a steep cap.
 * Part of the mining set: follows the contract in kit/core.ts.
 *
 * What it is FOR: hard cover in the middle of open ground, and a mark to steer by from the
 * ice. Its colliders are the foot, two blocks up the inside of the skirt and one in the cap;
 * the belfry between is open to a round, as it is drawn. It carries its foot down to the ground.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildCtx, type BuildParams, type Structure, type V3, band, streetSeed, ALLOY, BASALT, BASALT_PALE, IRON, PITCH, PLANK, TIMBER } from "../core";
import { SNOW, bar, boarding, drift, handOver, icicles, shutDoor } from "./boards";
import { shingled, soffit, tented } from "./mineChurch";

const FOOT = { r: 2.2, h: 0.8 };
const SKIRT = { r0: 2.05, r1: 1.3, y1: 7 };
const BELFRY = 9.3;
const TIP = 13.6;
const GILT = "#93843c";

export function buildChurchBell(mats: CelMaterialFactory, _p: BuildParams = {}, ctx?: BuildCtx): Structure {
  const b = new Build(mats, "churchBell");
  const m = boarding(mulberry32(streetSeed(FOOT.r, FOOT.r, TIP, ctx)), PITCH);
  const ground = (lx: number, lz: number): number => {
    if (!ctx) return 0;
    const cos = Math.cos(ctx.rotY);
    const sin = Math.sin(ctx.rotY);
    return ctx.terrain.surfaceAt(ctx.x + lx * cos + lz * sin, ctx.z - lx * sin + lz * cos) - ctx.y;
  };
  b.block({ w: FOOT.r * 2, h: FOOT.h, d: FOOT.r * 2, x: 0, y: FOOT.h / 2, z: 0 });
  b.block({ w: 3.7, h: 3.2, d: 3.7, x: 0, y: FOOT.h + 1.6, z: 0 });
  b.block({ w: 3, h: 3, d: 3, x: 0, y: 5.5, z: 0 });
  b.block({ w: 2.8, h: 2.2, d: 2.8, x: 0, y: BELFRY + 1.1, z: 0 });

  const sb = m.shell.sb;
  let low = 0;
  for (const x of [-2.2, 0, 2.2]) for (const z of [-2.2, 0, 2.2]) low = Math.min(low, ground(x, z));
  low -= 0.4;
  sb.box(FOOT.r * 2, FOOT.h - low, FOOT.r * 2, 0, (FOOT.h + low) / 2, 0, BASALT);
  sb.box(FOOT.r * 2 + 0.14, 0.16, FOOT.r * 2 + 0.14, 0, FOOT.h - 0.02, 0, BASALT_PALE);

  // The skirt, boarded up its rake: battens over the joints, a weathering halfway.
  const rAt = (y: number): number => SKIRT.r0 + ((SKIRT.r1 - SKIRT.r0) * (y - FOOT.h)) / (SKIRT.y1 - FOOT.h);
  band(m.shell.m(PITCH), 4, 0, SKIRT.r0, FOOT.h, SKIRT.r1, SKIRT.y1);
  for (const [sx, sz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const at = (y: number, e: number, out = 0): V3 => {
      const r = rAt(y) + out;
      return sx ? [sx * r, y, e * rAt(y)] : [e * rAt(y), y, sz * r];
    };
    for (let i = 0; i <= 8; i++) {
      // A corner's post is two faces' and stands once.
      if (sx && i % 8 === 0) continue;
      const e = -1 + i / 4;
      if (sz === -1 && Math.abs(e) < 0.3) bar(m, at(3.1, e, 0.02), at(SKIRT.y1, e, 0.02), 0.08, PITCH, 0.05);
      else bar(m, at(FOOT.h, e, 0.02), at(SKIRT.y1, e, 0.02), i % 8 ? 0.08 : 0.17, i % 8 ? PITCH : TIMBER, i % 8 ? 0.05 : 0.17);
    }
  }
  sb.box(rAt(4.1) * 2 + 0.34, 0.14, rAt(4.1) * 2 + 0.34, 0, 4.1, 0, TIMBER);
  shutDoor(m, "-z", rAt(1.9) - 0.12, 0, FOOT.h + 0.05, 0.9, 1.9, PLANK);

  // The belfry: posts, braces, and the bell on its yoke.
  sb.box(SKIRT.r1 * 2 + 0.5, 0.18, SKIRT.r1 * 2 + 0.5, 0, SKIRT.y1 + 0.05, 0, TIMBER);
  const p = SKIRT.r1 - 0.02;
  for (const a of [-1, 1]) {
    for (const c of [-1, 1]) sb.box(0.24, BELFRY - SKIRT.y1, 0.24, a * p, (BELFRY + SKIRT.y1) / 2, c * p, TIMBER);
    for (const y of [SKIRT.y1 + 0.75]) {
      sb.box(p * 2, 0.1, 0.1, 0, y, a * p, TIMBER);
      sb.box(0.1, 0.1, p * 2, a * p, y, 0, TIMBER);
    }
    for (const e of [-1, 1]) {
      bar(m, [e * p, BELFRY - 0.75, a * p], [e * (p - 0.65), BELFRY, a * p], 0.12, TIMBER);
      bar(m, [a * p, BELFRY - 0.75, e * p], [a * p, BELFRY, e * (p - 0.65)], 0.12, TIMBER);
    }
  }
  sb.box(p * 2, 0.24, 0.24, 0, BELFRY - 0.35, 0, TIMBER);
  const bell = m.lay.m(GILT);
  const prof = [[0.2, 8.62], [0.3, 8.4], [0.34, 8.05], [0.46, 7.78], [0.54, 7.68]];
  for (let i = 0; i + 1 < prof.length; i++) band(bell, 12, 0, prof[i + 1][0], prof[i + 1][1], prof[i][0], prof[i][1]);
  m.lay.sb.box(0.3, 0.22, 0.3, 0, 8.7, 0, IRON);
  m.lay.sb.box(0.1, 0.6, 0.1, 0, 7.85, 0, IRON);

  // The cap.
  shingled(m.shell.m(PITCH), [2.15, BELFRY - 0.05], [0.12, TIP], 9);
  tented(m, [2.15, BELFRY - 0.05], [0.12, TIP], 0.45, 0.2);
  soffit(m.rooms.m(PLANK), 2.12, BELFRY - 0.06, 1, BELFRY + 0.06);
  for (const a of [-1, 1]) for (const c of [-1, 1]) bar(m, [a * 2.13, BELFRY + 0.02, c * 2.13], [a * 0.12, TIP + 0.03, c * 0.12], 0.1, ALLOY, 0.06);
  sb.box(0.28, 0.28, 0.28, 0, TIP + 0.12, 0, GILT, { y: 0.785 });
  sb.box(0.07, 1, 0.07, 0, TIP + 0.7, 0, GILT);
  sb.box(0.6, 0.07, 0.3, 0.12, TIP + 0.95, 0, GILT, { y: 0.5 });
  sb.box(rAt(4.1) * 2 + 0.28, 0.1, rAt(4.1) * 2 + 0.28, 0, 4.21, 0, SNOW);
  for (const side of ["-z", "+z", "-x", "+x"] as const) {
    icicles(m, side, 2.12, -2.1, 2.1, BELFRY - 0.08, 0.5);
    drift(m, side, FOOT.r + 0.02, -FOOT.r, FOOT.r, (u) => (side === "-z" || side === "+z" ? ground(u, side === "-z" ? -2.4 : 2.4) : ground(side === "-x" ? -2.4 : 2.4, u)), 0.8);
  }
  handOver(m, b);
  return b;
}
