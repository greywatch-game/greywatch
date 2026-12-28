/**
 * wgsl/haze.ts — The colour far air is by the way one is looking (`celHaze`), and
 * the BEAMS standing in it: what every surface fogs to and what the storm sky's foot
 * is, in one function, so a palm at the fog wall stands in the same air as the sky
 * behind it.
 * Owns: the text of `hazeToward`, `hazeBase`, `fanFor`, `farBeams`, `nearBeams` and
 * `beamLit`, and `FAN`, how the beams are laid in their texture.
 * Invariants: at a strength of 0 (`hazeSun.a`, every map that states no storm) it
 * returns `fogColor` to the bit and reads no texture. TWO sets of beams, by how far
 * off they are, because that is how they move against the world as one walks: the FAR
 * ones, kilometres away, go along with the eye as the clouds do, and so are drawn on
 * the sky alone; the NEAR ones stand at places on the map, in the fog's own band, and
 * are the only ones drawn over anything that stands on it. Every beam of one light
 * meets the others where that light is, so both are pictures in ANGLES ROUND THE
 * LIGHT, laid by `stormShadow` (`wgsl/stormSky.ts`) into the GREEN of
 * `cloudShadowMap`, which a storm has no other use for (`cloudShadowRay.z` is 0 under
 * one, so `celCloud` reads red alone).
 * Never: declares a binding: its values are the frame's (`render/frame.ts`).
 */
import { CONFIG } from "../../config";

/**
 * The field's side; the two fans one over the other, each the turn round the light cut
 * into `strips` laid one over another and `rows` deep; and how far off the light, in
 * radians, the last row is.
 */
export const FAN = { side: CONFIG.sky.clouds.shadow.size, strips: 4, rows: CONFIG.sky.clouds.shadow.size / 8, span: 2.3 } as const;

export const CEL_HAZE = /* wgsl */ `
/** Where a way of looking is in the first fan, in texels. */
fn fanFor(d: vec3f) -> vec2f {
  let l = -uniforms.lightDir;
  let flat = max(length(l.xz), 1e-4);
  let c = clamp(dot(d, l), -1.0, 1.0);
  // The turn's seam is straight above the light, where there is only cloud.
  let turn = atan2(dot(d.xz, vec2f(l.z, -l.x)) / flat, (c * l.y - d.y) / flat) * 0.15915494 + 0.5;
  let strip = min(floor(turn * ${FAN.strips}.0), ${FAN.strips - 1}.0);
  let row = min(acos(c) / ${FAN.span}, 1.0) * ${FAN.rows - 1}.0;
  return vec2f((turn * ${FAN.strips}.0 - strip) * ${FAN.side - 1}.0, strip * ${FAN.rows}.0 + row) + 0.5;
}
fn farBeams(at: vec2f) -> f32 {
  return textureSampleLevel(cloudShadowMap, cloudShadowMapSampler, at / ${FAN.side}.0, 0.0).g;
}
/** The near ones thin out upward, as the mist they stand in does. */
fn nearBeams(at: vec2f, high: f32) -> f32 {
  return textureSampleLevel(cloudShadowMap, cloudShadowMapSampler, (at + vec2f(0.0, ${FAN.strips * FAN.rows}.0)) / ${FAN.side}.0, 0.0).g
    * (1.0 - smoothstep(0.10, 0.36, high));
}
/** A colour with that much of the light between it and the eye. */
fn beamLit(col: vec3f, beam: f32) -> vec3f {
  return col + uniforms.hazeBeam.rgb * (uniforms.hazeBeam.a * beam) * (1.0 - col);
}
/** The air without them: warm toward the light, and darker up against the cloud than along the ground. */
fn hazeBase(ray: vec3f) -> vec3f {
  let d = normalize(ray);
  let level = ray.xz / max(length(ray.xz), 1e-4);
  let side = clamp(dot(level, uniforms.hazeBearing.xy) * 0.5 + 0.5, 0.0, 1.0);
  let low = mix(uniforms.fogColor, uniforms.hazeSun.rgb, uniforms.hazeSun.a * pow(side, uniforms.hazeBearing.z));
  return mix(low, low * uniforms.hazeHigh, smoothstep(0.005, 0.11, d.y));
}
fn hazeToward(ray: vec3f) -> vec3f {
  if (uniforms.hazeSun.a <= 0.0) { return uniforms.fogColor; }
  let d = normalize(ray);
  // Some of the light stands behind what fogs, so a far palm is a shape in the beams.
  // Not along the ground, whose edge has to meet the sky's foot.
  let behind = smoothstep(0.0, 0.07, d.y);
  return beamLit(hazeBase(d) * (1.0 - 0.14 * behind), nearBeams(fanFor(d), d.y) * (1.0 - 0.3 * behind));
}
`;
