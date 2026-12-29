/**
 * bipod.ts — The Harris bipod folded forward under a rifle, for the two that
 * carry one (`DmrModel`, `SniperModel`).
 * Owns: its legs, springs, feet and the yoke they fold on. The clamp that holds
 * it is the rifle's, because its colour is.
 * Invariant: all of it is `KIT_BLACK`, so it is black on every finish; the
 * builder has to have painted that colour first (`WeaponBuild.paint`).
 *
 * Always folded: nothing in this game rests a weapon on anything, so deployed
 * legs would be geometry the player can never use, and folded is the state it is
 * carried in.
 */
import { KIT_BLACK, type WeaponBuild } from "./weaponKit";

/** Hangs it with its back at `z` and the top of its yoke at `y`; the feet reach 0.249 ahead. */
export function foldedBipod(b: WeaponBuild, y: number, z: number): void {
  b.slab("bipodYoke", KIT_BLACK, [
    [z + 0.054, y],
    [z + 0.006, y],
    [z - 0.002, y - 0.0085],
    [z + 0.0035, y - 0.026],
    [z + 0.016, y - 0.032],
    [z + 0.038, y - 0.029],
    [z + 0.054, y - 0.0195],
  ], 0.05, 0.003);
  b.pin("bipodPivot", KIT_BLACK, 0.01, 0.054, 0, y - 0.0155, z + 0.0215);
  for (const side of [-1, 1] as const) {
    const x = side * 0.0165;
    b.tube("bipodLeg", KIT_BLACK, 0.0155, 0.0155, 0.142, x, y - 0.015, z + 0.117);
    b.tube("bipodCollar", KIT_BLACK, 0.0185, 0.0185, 0.012, x, y - 0.015, z + 0.18);
    b.tube("bipodInner", KIT_BLACK, 0.0105, 0.0105, 0.042, x, y - 0.015, z + 0.206);
    b.tube("bipodFoot", KIT_BLACK, 0.0215, 0.017, 0.026, x, y - 0.015, z + 0.236);
    b.tube("bipodSpring", KIT_BLACK, 0.0075, 0.0075, 0.094, side * 0.022, y - 0.001, z + 0.101);
  }
}
