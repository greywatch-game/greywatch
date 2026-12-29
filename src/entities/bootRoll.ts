/**
 * bootRoll.ts — How a boot turns on the ground: about its HEEL while its toe is
 * up and about its TOE while its heel is.
 * Owns: `BOOT`, the three measures of the sole that say so, and `bootRoll`.
 * Invariants:
 * - The sole's lowest point stays at the height it was handed, whatever the
 *   pitch, and the point turned about does not move along the ground.
 * - **No import**: `scripts/fit-gait.mjs` loads this file by Node's type
 *   stripping, so the gait it fits and the pose that is made of it roll a boot
 *   the same way. Nothing here may be syntax that has to be compiled.
 * Never: allocates.
 */

/**
 * Off the ankle, metres: how far under it the sole is, how far behind it the
 * heel turns, and how far ahead of it the toe does — short of the cap, which is
 * where a foot bends and this boot is one piece.
 */
export const BOOT = { sole: 0.07, heel: 0.075, toe: 0.14 } as const;

/** Where the ankle goes when a boot lying flat is pitched to `pitch` (toe up positive): `ahead` along the boot, `up` over the ground. */
export function bootRoll<T extends { ahead: number; up: number }>(pitch: number, out: T): T {
  const s = Math.sin(pitch);
  const c = Math.cos(pitch);
  const end = pitch > 0 ? BOOT.heel : -BOOT.toe;
  out.ahead = end * c - BOOT.sole * s - end;
  out.up = end * s + BOOT.sole * c;
  return out;
}
