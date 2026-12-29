/**
 * magWell.ts — How far up into its weapon a seated magazine reaches, measured
 * off the two models' triangles.
 * Invariants: every surface handed in is in the weapon's own frame.
 * Never: a depth stated by a model. The reload offers a fresh magazine to the
 * mouth of the well canted and a little to one side, so a depth gone stale at
 * a rework puts its lips through the wall of the receiver.
 */
import type { Vector3 } from "../math";
import type { ViewSegment } from "./viewTree";

/** How much of a magazine is its top, for the section it goes in by (weapon units). */
const LIPS = 0.03;
/** Where across that section the weapon is looked for, as shares of it. */
const ACROSS = [0.05, 0.5, 0.95] as const;
const ALONG = [0.05, 0.275, 0.5, 0.725, 0.95] as const;

/**
 * The distance a magazine slides along `drop` (unit length, no x in it) before
 * the top of it is out from under everything of the weapon's: 0 for one that
 * only hangs below.
 */
export function wellDepth(weapon: readonly ViewSegment[], magazine: readonly ViewSegment[], drop: Vector3): number {
  // A point as [along the drop, across it fore and aft]; x is itself.
  const down = (p: ArrayLike<number>, i: number): number => p[i + 1] * drop.y + p[i + 2] * drop.z;
  const fore = (p: ArrayLike<number>, i: number): number => p[i + 1] * drop.z - p[i + 2] * drop.y;

  let top = Infinity;
  for (const m of magazine) {
    const p = m.geometry.positions;
    for (let i = 0; i < p.length; i += 3) top = Math.min(top, down(p, i));
  }
  let [x0, x1, u0, u1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const m of magazine) {
    const p = m.geometry.positions;
    for (let i = 0; i < p.length; i += 3) {
      if (down(p, i) > top + LIPS) continue;
      x0 = Math.min(x0, p[i]);
      x1 = Math.max(x1, p[i]);
      u0 = Math.min(u0, fore(p, i));
      u1 = Math.max(u1, fore(p, i));
    }
  }

  let deep = top;
  for (const w of weapon) {
    const p = w.geometry.positions;
    const ix = w.geometry.indices;
    for (let t = 0; t < ix.length; t += 3) {
      const [a, b, c] = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3];
      const [da, db, dc] = [down(p, a), down(p, b), down(p, c)];
      if (Math.max(da, db, dc) <= deep) continue;
      const [ua, ub, uc] = [fore(p, a), fore(p, b), fore(p, c)];
      const area = (p[b] - p[a]) * (uc - ua) - (p[c] - p[a]) * (ub - ua);
      if (Math.abs(area) < 1e-10) continue;
      for (const sx of ACROSS) {
        for (const su of ALONG) {
          const x = x0 + (x1 - x0) * sx - p[a];
          const u = u0 + (u1 - u0) * su - ua;
          const kb = (x * (uc - ua) - (p[c] - p[a]) * u) / area;
          const kc = ((p[b] - p[a]) * u - x * (ub - ua)) / area;
          if (kb < 0 || kc < 0 || kb + kc > 1) continue;
          deep = Math.max(deep, da + (db - da) * kb + (dc - da) * kc);
        }
      }
    }
  }
  return deep - top;
}
