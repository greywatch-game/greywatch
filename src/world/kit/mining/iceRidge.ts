/**
 * kit/mining/iceRidge.ts — buildIceRidge: where two sheets of fjord ice have met and gone up on
 * edge. Part of the mining set: follows the contract in kit/core.ts.
 *
 * `length` is how far it runs along X, its tall end at -X. Local zero is the
 * level ice at its middle.
 *
 * What it is FOR: cover on the one ground that has none. Its tall end hides a man standing and
 * the rest of it hides him kneeling, and it is run along by nobody: its slabs lean.
 *
 * Its colliders are the length's alone and the same wherever it stands; its slabs are seeded off
 * where that is, stand on those boxes, and rise past them only where no round is aimed.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildCtx, type BuildParams, type Mesher, type Structure, type V3, streetSeed } from "../core";
import { ICE, SNOW, boarding, drift, handOver } from "./boards";

/** The inside of thick ice, where it has broken: `icicles` wears the pale one. */
const DEEP = "#5f8596";
const LOW = 1.25;
const TALL = 2;

/** A plate of ice: an uneven outline in its own plane, `thick` through, broken faces darker than its top. */
function plate(top: Mesher, side: Mesher, at: V3, half: number, tall: number, thick: number, lean: number, turn: number, rnd: () => number): void {
  const n = 5 + Math.floor(rnd() * 2);
  const [cl, sl, ct, st] = [Math.cos(lean), Math.sin(lean), Math.cos(turn), Math.sin(turn)];
  // In the plate: `u` along the ridge, `v` up it, `w` through it.
  const put = (u: number, v: number, w: number): V3 => {
    const y = v * cl - w * sl;
    const z = v * sl + w * cl;
    return [at[0] + u * ct + z * st, at[1] + y, at[2] - u * st + z * ct];
  };
  const rim = Array.from({ length: n }, (_, i): [number, number] => {
    const a = ((i + 0.5 + (rnd() - 0.5) * 0.5) / n) * Math.PI * 2;
    const far = 0.82 + rnd() * 0.3;
    // Squarer than round, as a sheet that has cracked across is.
    const k = far / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)) * 0.9);
    return [Math.cos(a) * half * k, Math.sin(a) * tall * k];
  });
  const mid = put(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const [p, q] = [rim[i], rim[(i + 1) % n]];
    for (const s of [-1, 1]) {
      const c = put(0, 0, (s * thick) / 2);
      top.tri(c, put(p[0], p[1], (s * thick) / 2), put(q[0], q[1], (s * thick) / 2), [c[0] - mid[0], c[1] - mid[1], c[2] - mid[2]]);
    }
    const e = put((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0);
    side.quad(put(p[0], p[1], -thick / 2), put(q[0], q[1], -thick / 2), put(q[0], q[1], thick / 2), put(p[0], p[1], thick / 2), [e[0] - mid[0], e[1] - mid[1], e[2] - mid[2]]);
  }
}

export function buildIceRidge(mats: CelMaterialFactory, p: BuildParams = {}, ctx?: BuildCtx): Structure {
  const b = new Build(mats, "iceRidge");
  const len = p.length ?? 7;
  const rnd = mulberry32(streetSeed(len, 2, TALL, ctx));
  const m = boarding(rnd, ICE);
  const hump = 1.5 - len / 2;
  b.block({ w: len - 0.6, h: LOW, d: 1, x: 0, y: LOW / 2, z: 0 });
  b.block({ w: 2.4, h: TALL - LOW, d: 0.9, x: hump, y: (TALL + LOW) / 2, z: 0 });

  const [pale, deep] = [m.shell.m(ICE), m.shell.m(DEEP)];
  /** How high the ridge is meant to be at a place along it. */
  const crest = (x: number): number => (Math.abs(x - hump) < 1.3 ? TALL : LOW);
  // Two ranks leaning on each other, so neither side is a wall and there is no seeing through.
  const n = Math.ceil(len / 0.8);
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + 0.45 + ((i + 0.5 + (rnd() - 0.5) * 0.4) * (len - 0.9)) / n;
      const tall = crest(x) / 2 + 0.1 + rnd() * 0.22;
      plate(pale, deep, [x, tall - 0.12, s * 0.27], 0.62 + rnd() * 0.3, tall, 0.24 + rnd() * 0.16, -s * (0.1 + rnd() * 0.26), (rnd() - 0.5) * 0.5, rnd);
    }
  }
  // One or two that were pushed right over, along the tall end, and the rubble at its foot.
  for (let i = 0; i < 2; i++) plate(pale, deep, [hump + (i ? 0.7 : -0.5), TALL * 0.62, (i ? 1 : -1) * 0.2], 0.7, 1.15 + rnd() * 0.3, 0.32, (i ? 1 : -1) * (0.25 + rnd() * 0.15), (rnd() - 0.5) * 0.7, rnd);
  for (let i = 0; i < Math.round(len * 1.6); i++) {
    const s = rnd() < 0.5 ? -1 : 1;
    const big = 0.14 + rnd() * 0.24;
    plate(pale, deep, [(rnd() - 0.5) * len, big * 0.3, s * (0.75 + rnd() * 0.75)], big * 1.3, big, big * 0.8, 1.1 + rnd() * 0.7, rnd() * 3, rnd);
  }
  drift(m, "-z", 0.42, -len / 2 + 0.2, len / 2 - 0.2, () => 0, 1.5);
  drift(m, "+z", 0.42, -len / 2 + 0.5, len / 2 - 0.4, () => 0, 1.1);
  // What has settled in the lap of it.
  for (let x = -len / 2 + 0.7; x < len / 2 - 0.5; x += 0.9) {
    const y = crest(x) - 0.1;
    m.shell.m(SNOW).quad([x - 0.5, y - 0.12, -0.34], [x + 0.5, y - 0.12, -0.34], [x + 0.45, y + 0.06, 0.05], [x - 0.45, y + 0.06, 0.05], [0, 1, 0]);
    m.shell.m(SNOW).quad([x - 0.45, y + 0.06, 0.05], [x + 0.45, y + 0.06, 0.05], [x + 0.5, y - 0.12, 0.34], [x - 0.5, y - 0.12, 0.34], [0, 1, 0]);
  }
  if (len > 8) b.sound("ice", 0, 0.3, 0);
  handOver(m, b);
  return b;
}
