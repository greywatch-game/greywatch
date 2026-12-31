/**
 * snowMark.ts — What the baked colour buffer's blue channel says of a face that
 * looks up, on a map with snow (`EnvironmentSpec.snow`): whether the sky can
 * reach it. Written by `vertexShading.ts`, read by `shaders/wgsl/celSurface.ts`,
 * and a module of its own so neither has to load the other.
 * Invariant: both are far under any wear ramp's zero, so the grime draws nothing
 * where either is; the fragment takes the share between them.
 */
export const SNOW_OPEN = -4;
export const SNOW_SHUT = -2;
/** Open to the sky and WALKED: bare, with what has blown in lying over a part of it (`BoxSpec.trodden`). */
export const SNOW_TRODDEN = -2.76;
