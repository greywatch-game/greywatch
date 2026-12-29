/**
 * soldierBuild.ts — How one soldier differs from the next in the way they MOVE.
 * Owns: `SoldierBuild`, the build nobody in particular has (`PLAIN`), and the
 * one a roster slot has (`buildOf`).
 * Invariants:
 * - **It is seeded by the SLOT and by nothing about who is in it**, so a bot and
 *   a person in the same slot are built alike and a build gives away neither.
 * - **It is a picture.** A `Bot` is `PLAIN`: the simulation's own pose is what
 *   its muzzle is replayed from, and an outcome may not turn on whose gait is
 *   long. Nothing here changes how fast, how tall or how wide a body is, which
 *   are what is shot at.
 * - Small: a squad is a drilled one. At the ends of these ranges two men side by
 *   side fall out of step within a few paces, and neither looks odd alone.
 */
import { mulberry32 } from "../world/rng";

export interface SoldierBuild {
  /** How long a step is, of the measured one. A shorter one is taken more often. */
  readonly stride: number;
  /** How far the back is bent, radians forward. */
  readonly hunch: number;
  /** How much wider the boots go, m. */
  readonly wide: number;
  /** How far the shoulders turn against the hips, of what a rifle across them leaves. */
  readonly swing: number;
  /** How much lower the rifle hangs when it is down, m, and how much further its muzzle is, radians. */
  readonly slack: number;
  readonly droop: number;
  /** How hard the body throws itself into a start, a stop or a turn. */
  readonly drive: number;
  /** Where in a stride a life begins, radians, so that nobody put down together walks in step. */
  readonly phase: number;
}

export const PLAIN: SoldierBuild = {
  stride: 1, hunch: 0, wide: 0, swing: 1, slack: 0, droop: 0, drive: 1, phase: 0,
};

/** The build of the body in `slot`: the same every round. */
export function buildOf(slot: number): SoldierBuild {
  const rand = mulberry32(0x50d1e4 + slot * 7919);
  /** Between the two, and nearer the middle than the ends. */
  const some = (from: number, to: number): number => from + ((to - from) * (rand() + rand())) / 2;
  return {
    stride: some(0.92, 1.07),
    hunch: some(-0.03, 0.08),
    wide: some(-0.012, 0.03),
    swing: some(0.6, 1.5),
    slack: some(-0.02, 0.05),
    droop: some(-0.14, 0.14),
    drive: some(0.75, 1.25),
    phase: rand() * 2 * Math.PI,
  };
}
