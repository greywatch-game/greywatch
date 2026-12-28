/**
 * wgsl/fairSky.ts — A fair sky with the sun in it: open air, gold low down on the sun's
 * side, and broken cloud going by in front of it, drawn whole for every pixel of sky on
 * every frame (`render/StormSkyDraw.ts`). The cloud is the storm's sheet
 * (`wgsl/stormSky.ts`, `DECK`) painted in the storm's strokes (`wgsl/strokes.ts`).
 * Owns: `FAIR_SURFACE` (`fairSurface`).
 * Invariants: the sun is square on to the eye and never softer than a pixel; it and the air
 * stand still, and only the cloud moves; the sky's foot is `hazeBase`, which is what the
 * world fogs to; the alpha is 1, so the ink draws no line on it. `STORM_LITE` is the
 * phone's: the same sky off smaller tiles.
 * Never: declares a binding; reads a clock.
 */
import { CONFIG } from "../../config";
import { DECK } from "./stormSky";
import { STROKES } from "./strokes";

const S = CONFIG.sky.storm;
const F = CONFIG.sky.fair;
const P = CONFIG.sky.strokes;
const f = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));

export const FAIR_SURFACE = /* wgsl */ `
#include<celHaze>
#include<celDither>
${DECK}
${STROKES}
fn fairSurface() -> vec4f {
  let at = fragmentInputs.vAt;
  let ray = normalize(uniforms.stormForward.xyz + uniforms.stormRight.xyz * at.x + uniforms.stormUp.xyz * at.y);
  let pixel = max(length(dpdx(ray)), length(dpdy(ray)));
  let high = max(ray.y, 0.0);
  let toSun = uniforms.stormSun.xyz;
  let near = max(dot(ray, toSun), 0.0);
  let foot = hazeBase(ray);
  // How far round to the sun's side: off the ray as it is, so it comes to one value overhead and not to a pinwheel.
  let warm = pow(clamp(dot(ray.xz, uniforms.hazeBearing.xy) * 0.5 + 0.5, 0.0, 1.0), uniforms.hazeBearing.z);

  // The sheet: where the ray meets it, and what a pixel covers of it.
  let up = normalize(vec3f(ray.x, max(ray.y, 0.006), ray.z));
  let reach = shell(up.y, BASE);
  let p0 = up.xz * reach + uniforms.stormEye.xz;
  let px = dpdx(p0); let py = dpdy(p0);

  // The open air: the horizon's own colour on the sun's side and on the other, and cooler as it climbs. On the
  // sun's it goes by way of the other's rose: yellow straight into blue is khaki.
  var col = mix(uniforms.stormOpen.rgb, uniforms.skyLow.rgb, warm);
  col = mix(col, mix(uniforms.skyHigh.rgb, uniforms.stormOpen.rgb, 0.8 * warm), smoothstep(0.04, 0.48, high) * (1.0 - 0.25 * warm));
  col = mix(col, uniforms.skyZenith.rgb, smoothstep(0.20, 0.92, high) * (1.0 - 0.25 * warm));
  let glow = 0.16 * pow(near, 5.0) + 0.30 * pow(near, 40.0) + 0.50 * pow(near, 420.0);
  col = mix(col, uniforms.skyHalo.rgb, sat(uniforms.skyHalo.a * glow));
  let blaze = sat(0.85 * pow(near, 2600.0) + 0.40 * pow(near, 620.0));
  col = mix(col, uniforms.skyDisc.rgb, blaze);

  // The sun, in the picture's own plane, so it is a circle at the frame's edge as in its middle.
  let ahead = uniforms.stormForward.xyz;
  let off = length(ray / max(dot(ray, ahead), 1e-3) - toSun / max(dot(toSun, ahead), 1e-3));
  let radius = uniforms.skyDisc.w;
  let disc = select(0.0, 1.0 - smoothstep(radius - pixel, radius + pixel * 0.5, off), near > 0.9);
  col = mix(col, uniforms.skyDisc.rgb, disc);

  // The cloud: the storm's strokes, broken, with the evening between them.
  let q0 = laid(p0); let q = swept(q0); let qx = sweptBy(q0, laid(px)); let qy = sweptBy(q0, laid(py));
  let great = textureSampleGrad(stormTexture, stormTextureSampler, heap(p0), px / (TILE * ${f(S.heapScale)}), py / (TILE * ${f(S.heapScale)})).r - 0.5;
  let mass = great * uniforms.stormShape.y + uniforms.stormShape.x + ${f(F.bank)} * (1.0 - smoothstep(0.05, 0.22, high + great * 0.06))
    - ${f(F.parted)} * pow(near, 40.0) + bankAt(q, qx, qy) * 0.6;
  const BITE = ${f(F.bite)};
  let a = coat(q, qx, qy, ${f(P.coats[0])}, uniforms.strokeSlideA.xy, 0.02 - 0.62 * mass, 0.34, BITE);
  let b = coat(q, qx, qy, ${f(P.coats[1])}, uniforms.strokeSlideA.zw, 0.14 - 0.20 * mass, 0.32, BITE);
  let c = coat(q, qx, qy, ${f(P.coats[2])}, uniforms.strokeSlideB.xy, 0.20, 0.34, BITE);
  let d = coat(q, qx, qy, ${f(P.coats[3])}, uniforms.strokeSlideB.zw, 0.22, 0.40, BITE);
  // Small strokes gather along the great ones, and few of them lie out in the open air.
  let byB = max(mix(0.10, 1.0, sat(a.by * 1.3 - 0.2)), a.body * 0.75); let byC = max(max(a.by * a.by, b.by * 0.6 * byB), 0.05); let byD = max(max(a.by * a.by * 0.8, c.by * byC), 0.07);
  let nearB = 1.0 - 0.85 * smoothstep(7000.0, 16000.0, reach); let nearC = 1.0 - smoothstep(4200.0, 9000.0, reach); let nearD = 1.0 - smoothstep(1900.0, 3400.0, reach);

  // Low sun: a cloud between it and the eye is dark with a burning rim, and one across the sky from it shows its lit face.
  let low = 1.0 - smoothstep(0.03, 0.50, high);
  let gold = low * (0.25 + 0.75 * warm);
  let heart = mix(uniforms.stormDark.rgb, uniforms.stormDarkLow.rgb, gold);
  let thin = mix(uniforms.stormMid.rgb, uniforms.stormMidLow.rgb, gold);
  let through = 0.25 * pow(near, 5.0) + 0.55 * pow(near, 22.0) + 1.0 * pow(near, 200.0);
  let glare = sat(0.45 + 0.35 * gold + through);
  let lit = mix(uniforms.stormBright.rgb, uniforms.stormBrightLow.rgb, sat(gold + through));
  let faced = 0.22 * (1.0 - warm);
  let deep = sat(0.42 + faced - 0.40 * mass);
  col = mix(col, mix(heart, thin, sat(deep + a.tone * 0.6)), a.body * 0.92);
  col = mix(col, mix(heart, thin, sat(deep - 0.30 + a.tone * 0.9)), a.body * smoothstep(0.05, 0.35, a.tone) * 0.6);
  col = mix(col, lit, sat(through * 1.1) * a.body * a.by * 0.75);
  col = mix(col, lit, a.edge * (0.35 + 0.65 * glare));
  col = mix(col, mix(heart, thin, sat(deep + 0.20 + b.tone)), b.body * 0.55 * nearB * byB);
  col = mix(col, lit, b.edge * (0.25 + 0.70 * glare) * smoothstep(-0.25, 0.15, b.tone) * nearB * byB);
  col = mix(col, mix(heart, thin, sat(deep + 0.28 + c.tone * 0.9)), c.body * 0.45 * nearC * byC);
  col = mix(col, lit, c.edge * (0.15 + 0.60 * glare) * smoothstep(-0.1, 0.25, c.tone) * nearC * byC);
  col = mix(col, mix(heart, thin, sat(deep + 0.30 + d.tone * 0.9)), d.body * 0.38 * nearD * byD);
  col = mix(col, lit, d.edge * 0.20 * smoothstep(-0.1, 0.25, d.tone) * nearD * byD);
  // The sun burns through whatever is thin enough.
  col = mix(col, uniforms.skyDisc.rgb, max(disc * 0.9, blaze * 0.75));

  // Air, and the sunlight standing in it.
  let fan = fanFor(ray);
  // Across the sky from the sun a beam is a stripe with nothing to come from.
  col = beamLit(col, farBeams(fan) * smoothstep(0.15, 0.80, near));
  col = mix(col, foot, max((1.0 - exp(-pow(reach / ${f(S.airMetres)}, 1.5))) * 0.55, exp(-pow(high * ${f(F.footFall)}, 1.6)) * 0.97));
  if (ray.y <= 0.0) { col = foot; }
  col = beamLit(col, nearBeams(fan, ray.y));
  return vec4f(dither(clamp(col + uniforms.stormFlash.rgb, vec3f(0.0), vec3f(1.0))), 1.0);
}
`;
