/**
 * wgsl/nightSky.ts — A night: a dark blue sky with its stars, the moon, and a
 * thin broken layer of cloud going by in front of them, drawn whole for every pixel of
 * sky on every frame (`render/StormSkyDraw.ts`). The layer is the storm's sheet
 * (`wgsl/stormSky.ts`, `DECK`) painted in the storm's strokes (`wgsl/strokes.ts`), with
 * the night between them.
 * Owns: `NIGHT_SURFACE` (`nightSurface`).
 * Invariants: a star, the moon's edge and its seas are sized in ANGLES and never under a
 * pixel, so they are as sharp as the frame is at any size and do not smear overhead; the
 * stars, the band and the moon stand still, and only the cloud moves; the sky's foot is
 * `hazeBase`, which is what the world fogs to; the alpha is 1, so the ink draws no line
 * on it. `STORM_LITE` is the phone's: the same sky off smaller tiles, without the faintest stars.
 * `STORM_VENT` is a night over a crater: no moon, the light at a place (`nightVent`), and the
 * cloud closed over it and down the wind in the ash's own colour, which is what the head of
 * the column goes to (`systems/Plume.ts`), so the one becomes the other.
 * `STORM_AURORA` hangs the northern lights behind the cloud (`wgsl/aurora.ts`).
 * Never: declares a binding; reads a clock; makes a star twinkle.
 */
import { CONFIG } from "../../config";
import { AURORA_WGSL } from "./aurora";
import { DECK } from "./stormSky";
import { STROKES } from "./strokes";

const S = CONFIG.sky.storm;
const N = CONFIG.sky.moonlit;
const P = CONFIG.sky.strokes;
const C = CONFIG.sky.eruption.canopy;
const f = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));

/** The moon's seas as they lie: across and up in shares of its radius, how wide, how tall, how dark. */
const SEAS: readonly (readonly [number, number, number, number, number])[] = [
  [-0.32, 0.5, 0.31, 0.27, 1],
  [0.22, 0.44, 0.2, 0.18, 1],
  [0.36, 0.13, 0.25, 0.19, 1],
  [0.73, 0.28, 0.1, 0.14, 0.95],
  [0.62, -0.09, 0.15, 0.2, 0.85],
  [0.45, -0.24, 0.11, 0.11, 0.8],
  [-0.62, 0.16, 0.24, 0.42, 0.9],
  [-0.28, -0.02, 0.24, 0.17, 0.75],
  [-0.58, -0.38, 0.12, 0.12, 0.9],
  [-0.2, -0.35, 0.24, 0.16, 0.8],
  [0.02, 0.8, 0.42, 0.055, 0.6],
];

export const NIGHT_SURFACE = /* wgsl */ `
#include<celHaze>
#include<celDither>
${DECK}
${STROKES}
#ifdef STORM_AURORA
${AURORA_WGSL}
#endif

fn hash4(p: vec3f) -> vec4f {
  var q = fract(vec4f(p.xyzx) * vec4f(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
/** One star or none in each cell of a cube laid round the eye, never nearer a cell's edge than it is wide. */
fn starsIn(d: vec3f, cells: f32, share: f32, pixel: f32, least: f32, most: f32) -> vec3f {
  let a = abs(d);
  var at: vec2f; var face: f32;
  if (a.y >= a.x && a.y >= a.z) { at = d.xz / a.y; face = select(1.0, 2.0, d.y > 0.0); }
  else if (a.x >= a.z) { at = d.yz / a.x; face = select(3.0, 4.0, d.x > 0.0); }
  else { at = d.xy / a.z; face = select(5.0, 6.0, d.z > 0.0); }
  let grid = (atan(at) * 1.2732395 * 0.5 + 0.5) * cells;
  let cell = floor(grid);
  let h = hash4(vec3f(cell, face * 17.0 + cells));
  if (h.w > share) { return vec3f(0.0); }
  let to = tan(((cell + 0.2 + 0.6 * h.xy) / cells * 2.0 - 1.0) * 0.78539816);
  var s: vec3f;
  if (face < 2.5) { s = vec3f(to.x, sign(d.y), to.y); } else if (face < 4.5) { s = vec3f(sign(d.x), to.x, to.y); } else { s = vec3f(to.x, to.y, sign(d.z)); }
  let off = d - normalize(s);
  let bright = pow(h.z, 5.0);
  let wide = max(mix(least, most, bright), pixel * 0.7);
  var light = exp(-dot(off, off) / (wide * wide)) * mix(0.14, 1.0, sqrt(bright));
  // The few brightest are drawn as a pen draws a star.
  let x = abs(dot(off, uniforms.stormRight.xyz)) / length(uniforms.stormRight.xyz);
  let y = abs(dot(off, uniforms.stormUp.xyz)) / length(uniforms.stormUp.xyz);
  let arm = wide * 7.0;
  light += smoothstep(0.55, 1.0, bright) * 0.55 * max(sat(1.0 - x / arm) * sat(1.0 - y / (wide * 0.7)), sat(1.0 - y / arm) * sat(1.0 - x / (wide * 0.7)));
  // Most are the sky's own white; a few are blue or amber.
  return mix(vec3f(1.0), mix(vec3f(1.0, 0.80, 0.60), vec3f(0.68, 0.82, 1.0), step(0.4, fract(h.w * 57.0))), 0.75 * fract(h.x * 91.0)) * light;
}

const SEAS = array<vec4f, ${SEAS.length}>(${SEAS.map((s) => `vec4f(${s.slice(0, 4).map(f).join(", ")})`).join(", ")});
const DEEP = array<f32, ${SEAS.length}>(${SEAS.map((s) => f(s[4])).join(", ")});
/** The moon's face at a place on its disc, 0..1 of the way from its shade to its light. */
fn faceAt(at: vec2f) -> f32 {
  let rough = textureSampleLevel(stormTexture, stormTextureSampler, at * 0.055 + 0.37, 0.0).rgb - 0.5;
  let fine = textureSampleLevel(stormTexture, stormTextureSampler, at * 0.17 + 0.11, 0.0).rgb - 0.5;
  let p = at + rough.rb * 0.22 + fine.br * 0.10;
  var sea = 0.0;
  for (var i = 0; i < ${SEAS.length}; i++) {
    let q = (p - SEAS[i].xy) / SEAS[i].zw;
    sea += exp(-dot(q, q) * 0.95) * DEEP[i];
  }
  // Neighbours run together, as they do, and a shore is broken.
  sea = smoothstep(0.30, 0.62, sea + rough.g * 0.30 + fine.g * 0.34);
  // Tycho and Copernicus, and the bright dust thrown out round them.
  let t = p - vec2f(-0.10, -0.68); let c = p - vec2f(-0.36, 0.16);
  let spoke = 0.5 + 0.5 * cos(atan2(t.y, t.x) * 9.0 + rough.g * 9.0);
  let thrown = exp(-dot(t, t) * 26.0) * 0.9 + exp(-length(t) * 2.7) * 0.5 * spoke * spoke + exp(-dot(c, c) * 95.0) * 0.8;
  return sat(0.84 - sea * (0.60 + fine.b * 0.7) + thrown * 0.30 + fine.r * 0.22);
}

const WIND = vec2f(${CONFIG.wind.dir.map(f).join(", ")});
fn nightSurface() -> vec4f {
  let at = fragmentInputs.vAt;
  let ray = normalize(uniforms.stormForward.xyz + uniforms.stormRight.xyz * at.x + uniforms.stormUp.xyz * at.y);
  let pixel = max(length(dpdx(ray)), length(dpdy(ray)));
  let high = max(ray.y, 0.0);
  let toMoon = uniforms.stormSun.xyz;
  let near = max(dot(ray, toMoon), 0.0);
  let foot = hazeBase(ray);

  // The sheet: where the ray meets it, and what a pixel covers of it.
  let up = normalize(vec3f(ray.x, max(ray.y, 0.006), ray.z));
  let reach = shell(up.y, BASE);
  let p0 = up.xz * reach + uniforms.stormEye.xz;
  let px = dpdx(p0); let py = dpdy(p0);

  // The night behind it: darkest overhead, and lit round the moon.
  var col = mix(uniforms.skyLow.rgb, uniforms.skyHigh.rgb, smoothstep(0.0, 0.42, high));
  col = mix(col, uniforms.skyZenith.rgb, smoothstep(0.25, 0.95, high));
#ifdef STORM_VENT
  // Kept close to the crater: orange laid thin over blue is maroon.
  let glow = 0.04 * pow(near, 12.0) + 0.16 * pow(near, 70.0) + 0.45 * pow(near, 420.0);
  let dim = 1.0 - sat(1.4 * pow(near, 40.0));
#else
  let glow = 0.10 * pow(near, 4.0) + 0.20 * pow(near, 26.0) + 0.42 * pow(near, 190.0) + 0.28 * pow(near, 900.0);
  let dim = 1.0 - sat(1.5 * pow(near, 7.0));
#endif

  // The band, across the half of the sky the moon is not in.
  let pole = vec3f(${N.band.pole.map(f).join(", ")});
  let across = dot(ray, pole);
  let inBand = exp(-across * across * ${f(1 / (N.band.wide * N.band.wide))});
  var dust = 0.0;
  if (inBand > 0.02) {
    let side = normalize(cross(pole, vec3f(0.0, 1.0, 0.0)));
    let along = atan2(dot(ray, cross(side, pole)), dot(ray, side)) * 0.15915494;
    let level = log2(max(pixel * 0.35 * f32(textureDimensions(stormTexture).x), 1.0));
    let n = textureSampleLevel(stormTexture, stormTextureSampler, vec2f(along * 2.0, across * 0.36 + 0.2), level).rgb - 0.5;
    let m = textureSampleLevel(stormTexture, stormTextureSampler, vec2f(along * 7.0, across * 1.2 + 0.6), level + 1.8).rgb - 0.5;
    let rift = smoothstep(0.02, 0.34, n.b * 0.9 + m.r * 0.6 + 0.30 * exp(-across * across * 260.0));
    dust = inBand * sat(0.55 + n.r * 0.9 + m.g * 0.9) * (1.0 - 0.8 * rift);
  }
  let clear = dim * smoothstep(0.03, 0.30, high);
  col += uniforms.nightDust.rgb * (uniforms.nightDust.a * dust * clear);
  var stars = starsIn(ray, ${f(N.stars.cells)}, ${f(N.stars.share)}, pixel, ${f(N.stars.least)}, ${f(N.stars.most)});
#ifndef STORM_LITE
  stars += starsIn(ray, ${f(N.stars.fineCells)}, 0.22 + 0.9 * dust, pixel, ${f(N.stars.least * 0.7)}, ${f(N.stars.least)}) * (0.7 + 1.1 * dust);
#endif
  col += uniforms.nightStar.rgb * stars * (uniforms.nightStar.a * clear);
  col += uniforms.skyHalo.rgb * (uniforms.skyHalo.a * glow) * (1.0 - col);

#ifdef STORM_AURORA
  col += auroraAt(ray, pixel) * (1.0 - col);
#endif

#ifndef STORM_VENT
  // The moon, square on to the eye and upright.
  let ahead = uniforms.stormForward.xyz;
  let off = ray / max(dot(ray, ahead), 1e-3) - toMoon / max(dot(toMoon, ahead), 1e-3);
  let far = length(off);
  let radius = uniforms.skyDisc.w;
  if (near > 0.9 && far < radius + pixel) {
    // Asked in the picture's own plane, so it is a circle at the frame's edge as in its middle.
    let east = normalize(cross(vec3f(0.0, 1.0, 0.0), toMoon));
    let disc = normalize(vec2f(dot(off, east), dot(off, cross(toMoon, east))) + 1e-7) * far / radius;
    let limb = sqrt(max(1.0 - dot(disc, disc), 0.0));
    let face = mix(uniforms.nightSeas.rgb, uniforms.skyDisc.rgb, faceAt(disc)) * mix(0.80, 1.0, smoothstep(0.0, 0.55, limb));
    col = mix(col, face, 1.0 - smoothstep(radius - pixel, radius + pixel * 0.5, far));
  }
#endif

  // The cloud: the storm's strokes, thin and broken, with the night between them.
  let q0 = laid(p0); let q = swept(q0); let qx = sweptBy(q0, laid(px)); let qy = sweptBy(q0, laid(py));
  let great = textureSampleGrad(stormTexture, stormTextureSampler, heap(p0), px / (TILE * ${f(S.heapScale)}), py / (TILE * ${f(S.heapScale)})).r - 0.5;
#ifdef STORM_VENT
  // Ash lies thick over the crater and down the wind from it, and is lit from under.
  let off = p0 - uniforms.nightVent.xz;
  let down = dot(off, WIND); let side = dot(off, vec2f(-WIND.y, WIND.x)) + great * 1400.0;
  let spread = side / (${f(C.wide)} + max(down, 0.0) * ${f(C.spread)});
  let gathered = ${f(C.fed)} * exp(-spread * spread) * smoothstep(${f(-C.back)}, ${f(-C.back * 0.3)}, down) * exp(-max(down, 0.0) / ${f(C.length)});
  let under = pow(1.0 + dot(off, off) * ${f(1 / (C.lit * C.lit))}, -1.25);
#else
  let gathered = -${f(N.parted)} * pow(near, 60.0);
#endif
  let mass = great * uniforms.stormShape.y + uniforms.stormShape.x + ${f(N.bank)} * (1.0 - smoothstep(0.05, 0.22, high + great * 0.06))
    + gathered + bankAt(q, qx, qy) * 0.6;
  // Against a dark sky a tear that goes through is an eye looking out of the cloud.
  const BITE = 0.09;
  let a = coat(q, qx, qy, ${f(P.coats[0])}, uniforms.strokeSlideA.xy, -0.02 - 0.62 * mass, 0.80, BITE);
  let b = coat(q, qx, qy, ${f(P.coats[1])}, uniforms.strokeSlideA.zw, 0.14 - 0.20 * mass, 0.60, BITE);
  let c = coat(q, qx, qy, ${f(P.coats[2])}, uniforms.strokeSlideB.xy, 0.20, 0.45, BITE);
  let d = coat(q, qx, qy, ${f(P.coats[3])}, uniforms.strokeSlideB.zw, 0.22, 0.40, BITE);
  // Small strokes gather along the great ones, and few of them lie out over the stars.
  let byB = max(mix(0.10, 1.0, sat(a.by * 1.3 - 0.2)), a.body * 0.75); let byC = max(max(a.by * a.by, b.by * 0.6 * byB), 0.05); let byD = max(max(a.by * a.by * 0.8, c.by * byC), 0.07);
  let nearB = 1.0 - 0.65 * smoothstep(9000.0, 20000.0, reach); let nearC = 1.0 - smoothstep(4200.0, 9000.0, reach); let nearD = 1.0 - smoothstep(1900.0, 3400.0, reach);

  // Dark at its heart, paler where it is thin, silver along the rims the moon finds and where it is behind.
  let through = 0.20 * pow(near, 4.0) + 0.80 * pow(near, 24.0) + 1.1 * pow(near, 170.0);
#ifdef STORM_VENT
  let glare = sat(0.8 * through + 0.8 * under);
#else
  let glare = sat(0.10 + 0.25 * pow(near, 3.0) + 1.4 * through);
#endif
#ifdef STORM_VENT
  // Where it lies thick it is the ash's own colour, which is what the column's head goes to, and it closes the sky.
  let ashen = smoothstep(0.30, 0.95, gathered + great * 0.5);
  let heart = mix(uniforms.stormDark.rgb, uniforms.nightSeas.rgb * 0.66, ashen); let thin = mix(uniforms.stormMid.rgb, uniforms.nightSeas.rgb * 1.70, ashen);
  let belly = mix(uniforms.nightSeas.rgb, uniforms.stormBright.rgb, 0.30 * under * under);
  col = mix(col, belly, ashen * 0.96);
#else
  let heart = uniforms.stormDark.rgb; let thin = uniforms.stormMid.rgb;
#endif
#ifdef STORM_VENT
  let lit = mix(uniforms.skyDisc.rgb, uniforms.stormBright.rgb, glare);
#else
  let lit = mix(mix(thin, uniforms.stormBright.rgb, 0.22), uniforms.stormBright.rgb, glare);
#endif
  let deep = sat(0.46 - 0.45 * mass);
  col = mix(col, mix(heart, thin, sat(deep + a.tone * 0.5)), a.body * 0.92);
  col = mix(col, mix(heart, thin, sat(deep - 0.30 + a.tone * 0.9)), a.body * smoothstep(0.05, 0.35, a.tone) * 0.6);
  col = mix(col, uniforms.stormBright.rgb, sat(through * 1.1) * a.body * a.by * 0.75);
  col = mix(col, lit, a.edge * (0.30 + 0.65 * glare));
  col = mix(col, mix(heart, thin, sat(deep + 0.20 + b.tone)), b.body * 0.55 * nearB * byB);
  col = mix(col, lit, b.edge * (0.20 + 0.66 * glare) * smoothstep(-0.25, 0.15, b.tone) * nearB * byB);
  col = mix(col, mix(heart, thin, sat(deep + 0.28 + c.tone * 0.9)), c.body * 0.45 * nearC * byC);
  col = mix(col, lit, c.edge * (0.15 + 0.60 * glare) * smoothstep(-0.1, 0.25, c.tone) * nearC * byC);
  col = mix(col, mix(heart, thin, sat(deep + 0.30 + d.tone * 0.9)), d.body * 0.38 * nearD * byD);
  col = mix(col, lit, d.edge * 0.20 * smoothstep(-0.1, 0.25, d.tone) * nearD * byD);

  // Air, and the moonlight standing in it.
  let fan = fanFor(ray);
  col = beamLit(col, farBeams(fan));
  col = mix(col, foot, max((1.0 - exp(-pow(reach / ${f(S.airMetres)}, 1.5))) * 0.55, exp(-pow(high * ${f(N.footFall)}, 1.6)) * 0.97));
  if (ray.y <= 0.0) { col = foot; }
  col = beamLit(col, nearBeams(fan, ray.y));
  return vec4f(dither(clamp(col + uniforms.stormFlash.rgb, vec3f(0.0), vec3f(1.0))), 1.0);
}
`;
