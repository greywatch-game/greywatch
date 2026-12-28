/**
 * wgsl/stormSky.ts — A storm: one heavy, broken layer of cloud over the whole
 * map, drawn whole for every pixel of sky on every frame (`render/StormSkyDraw.ts`).
 * How thick it is comes out of a noise tile (`wgsl/stormTile.ts`), and it is PAINTED in
 * long strokes over that (`wgsl/strokes.ts`), so it is of one drawing with the inked world.
 * Owns: `STORM_VERTEX`, `STORM_SURFACE` (`stormSurface`, the sky) and
 * `STORM_SHADOW` (`stormShadow`, the layer's shadow in `celCloud`'s key space, and the
 * two fans of beams `wgsl/haze.ts` reads).
 * Invariants: the layer is a sheet over the MAP, slid by the wind and asked where
 * the pixel's ray meets it, so nothing is repainted, faded or stepped; its shadow, its
 * beams and its picture share the great heaps and `openedAt`, so light comes down where
 * the sky is thin, and the strokes are the picture's alone;
 * the sky's foot is `hazeToward`, which is what the world fogs to; the alpha is 1,
 * as the dome's was, so the ink draws no line on it.
 * `STORM_LITE` is the phone's: the same picture off smaller tiles, and beams in fewer steps.
 * Never: declares a binding; reads a clock (the slide is handed to it).
 */
import { CONFIG } from "../../config";
import { FAN } from "./haze";
import { STROKES } from "./strokes";

const S = CONFIG.sky.storm;
const P = CONFIG.sky.strokes;
const f = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));

/**
 * One triangle over the frame at the far plane: it shows where nothing was drawn. A
 * whole module, because a stage that reads no attribute is not one `assembleVertex`
 * makes; its y is turned over as every pass into a texture is (`FRAME_TARGETS.flipY`).
 */
export const STORM_VERTEX = /* wgsl */ `
struct Corner { @builtin(position) position: vec4f, @location(0) vAt: vec2f }
@vertex fn main(@builtin(vertex_index) i: u32) -> Corner {
  let at = vec2f(f32((i & 1u) * 4u) - 1.0, f32((i >> 1u) * 4u) - 1.0);
  return Corner(vec4f(at.x, -at.y, 1.0, 1.0), at);
}
`;

/** The sheet: where a ray meets it, and how thick it is at a place. A night's cloud is the same one (`wgsl/nightSky.ts`). */
export const DECK = /* wgsl */ `
const BASE: f32 = ${f(S.base)};
const EARTH: f32 = ${f(S.curve)};

fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }

/** Metres along a ray climbing at y to a layer h up, over a ground that curves away. */
fn shell(y: f32, h: f32) -> f32 {
  let b = EARTH * y;
  return -b + sqrt(b * b + 2.0 * EARTH * h + h * h);
}

const TILE: f32 = ${f(S.tile)};
// Four readings of one tile at four sizes, each turned its own way so no two line
// up, and each slid at its own rate: that is what changes a cloud's shape.
fn turned(p: vec2f, c: f32, s: f32) -> vec2f { return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
fn heap(p: vec2f) -> vec2f { return turned(p, 0.7648, 0.6442) / (TILE * ${f(S.heapScale)}) + uniforms.stormSlideA.xy; }
fn body(p: vec2f) -> vec2f { return p / TILE + uniforms.stormSlideA.zw; }
fn curl(p: vec2f) -> vec2f { return turned(p, -0.9041, 0.4274) / (TILE * ${f(S.curlScale)}) + uniforms.stormSlideB.xy; }
fn wisp(p: vec2f) -> vec2f { return turned(p, -0.3233, 0.9463) / (TILE * ${f(S.wispScale)}) + uniforms.stormSlideB.zw; }
fn thickAt(p: vec2f, blur: f32) -> f32 {
  let h = textureSampleLevel(stormTexture, stormTextureSampler, heap(p), blur).r - 0.5;
  let b = textureSampleLevel(stormTexture, stormTextureSampler, body(p), 1.0 + blur).r - 0.5;
  return uniforms.stormShape.x + h * uniforms.stormShape.y + b * uniforms.stormShape.z;
}
`;

/**
 * How the sheet is changed by where it is seen from: torn low down under the light,
 * closed overhead. The beams ask it of the same place on the sheet, so what is seen
 * as a gap is what lets one through.
 */
const OPENED = /* wgsl */ `
fn tornAt(high: f32, warm: f32) -> f32 {
  return smoothstep(${f(S.tear[0])}, ${f(S.tear[1])}, high) * (1.0 - smoothstep(${f(S.tear[2])}, ${f(S.tear[3])}, high)) * warm * warm;
}
fn shutAt(high: f32) -> f32 { return smoothstep(0.16, 0.60, high); }
/** What that adds to the sheet's thickness: a bank along the horizon, a tear over it, a lid overhead. */
fn openedAt(high: f32, warm: f32) -> f32 {
#ifdef STORM_NIGHT
  return 0.0;
#endif
  return shutAt(high) * ${f(S.shut)} + (1.0 - smoothstep(${f(S.tear[0])}, ${f(S.tear[1])}, high)) * ${f(S.bank)} - tornAt(high, warm) * ${f(S.torn)};
}
`;

/** The sky: a wash of tone by how thick the sheet is, and four coats of strokes over it (`wgsl/strokes.ts`), great to small. */
export const STORM_SURFACE = /* wgsl */ `
#include<celHaze>
${OPENED}
#include<celDither>
${DECK}
${STROKES}
fn stormSurface() -> vec4f {
  let at = fragmentInputs.vAt;
  let ray = normalize(uniforms.stormForward.xyz + uniforms.stormRight.xyz * at.x + uniforms.stormUp.xyz * at.y);
  let high = max(ray.y, 0.0);
  let toLight = uniforms.stormSun.xyz;
  let sun = max(dot(ray, toLight), 0.0);
  let foot = hazeBase(ray);
  let level = ray.xz / max(length(ray.xz), 1e-4);
  let warm = pow(clamp(dot(level, uniforms.hazeBearing.xy) * 0.5 + 0.5, 0.0, 1.0), uniforms.hazeBearing.z);

  let up = normalize(vec3f(ray.x, max(ray.y, 0.006), ray.z));
  let reach = shell(up.y, BASE);
  let p0 = up.xz * reach + uniforms.stormEye.xz;
  let px = dpdx(p0); let py = dpdy(p0);
  let q0 = laid(p0); let q = swept(q0); let qx = sweptBy(q0, laid(px)); let qy = sweptBy(q0, laid(py));

  // The wash under the strokes: how thick the sheet is, in one long breath of tone.
  let great = textureSampleGrad(stormTexture, stormTextureSampler, heap(p0), px / (TILE * ${f(S.heapScale)}), py / (TILE * ${f(S.heapScale)})).r - 0.5;
  // Banks that run as the strokes do: a round one shows through them as a hole.
  let kb = vec2f(1.0 / (${f(P.banks)} * ${f(P.drawnOut)}), 1.0 / ${f(P.banks)});
  let some = textureSampleGrad(strokeTexture, strokeTextureSampler, q * kb + uniforms.strokeAxis.zw, qx * kb, qy * kb).b;
  let mass = great * uniforms.stormShape.y + uniforms.stormShape.x + openedAt(high + great * ${f(S.uneven)}, warm) + some * 0.5;

  let a = coat(q, qx, qy, ${f(P.coats[0])}, uniforms.strokeSlideA.xy, 0.30 - 0.62 * mass, 0.75);
  let b = coat(q, qx, qy, ${f(P.coats[1])}, uniforms.strokeSlideA.zw, 0.12, 0.60);
  let c = coat(q, qx, qy, ${f(P.coats[2])}, uniforms.strokeSlideB.xy, 0.16, 0.45);
  let d = coat(q, qx, qy, ${f(P.coats[3])}, uniforms.strokeSlideB.zw, 0.18, 0.40);
  // Small strokes gather along the edges of the greater ones, and leave a cloud's middle at rest.
  let byB = mix(0.45, 1.0, a.by); let byC = max(max(a.by, b.by * 0.75 * byB), 0.34); let byD = max(max(a.by * 0.8, c.by * byC), 0.40);
  // A coat gives out where its strokes would crowd into lines, and the finest is only for overhead.
  let nearB = 1.0 - 0.65 * smoothstep(9000.0, 20000.0, reach); let nearC = 1.0 - smoothstep(4200.0, 9000.0, reach); let nearD = 1.0 - smoothstep(1900.0, 3400.0, reach);

  let low = 1.0 - smoothstep(0.03, 0.42, high);
  let gold = low * (0.30 + 0.70 * warm);
  let dark = mix(uniforms.stormDark.rgb, uniforms.stormDarkLow.rgb, gold);
  let mid = mix(uniforms.stormMid.rgb, uniforms.stormMidLow.rgb, gold);
  let glare = sat(low * (0.35 + 0.65 * warm) + pow(sun, 3.0));
  let bright = mix(uniforms.stormBright.rgb, uniforms.stormBrightLow.rgb, glare);
  let lit = mix(mix(mid, bright, 0.42), mix(uniforms.stormRim.rgb, bright, 0.5), glare);

  // The air in the breaks, and the clouds laid over it coat by coat, each near the last in tone.
  var open = mix(uniforms.stormBrightLow.rgb, mix(uniforms.stormOpen.rgb, uniforms.stormMid.rgb, 0.45), smoothstep(0.03, 0.42, high));
  open = mix(open, mix(uniforms.stormRim.rgb, bright, 0.7), sat(0.75 * pow(sun, 4.0)));
  let deep = sat(0.60 - 0.60 * mass);
  var col = mix(open, mix(dark, mid, sat(deep + 0.30)), sat(0.66 + 0.55 * mass - 0.25 * low));
  col = mix(col, mix(dark, mid, sat(deep + a.tone * 0.35)), a.body * 0.94);
  col = mix(col, mix(dark, mid, sat(deep - 0.25 + a.tone * 0.9)), a.body * smoothstep(0.05, 0.35, a.tone) * 0.6);
  col = mix(col, lit, a.edge * (0.35 + 0.60 * glare));
  col = mix(col, mix(dark, mid, sat(deep + 0.12 + b.tone * 1.0)), b.body * 0.60 * nearB * byB);
  col = mix(col, lit, b.edge * (0.22 + 0.66 * glare) * smoothstep(-0.25, 0.15, b.tone) * nearB * byB);
  col = mix(col, mix(dark, mid, sat(deep + 0.20 + c.tone * 0.9)), c.body * 0.5 * nearC * byC);
  col = mix(col, lit, c.edge * (0.16 + 0.60 * glare) * smoothstep(-0.1, 0.25, c.tone) * nearC * byC);
  col = mix(col, mix(dark, mid, sat(deep + 0.22 + d.tone * 0.9)), d.body * 0.42 * nearD * byD);
  col = mix(col, lit, d.edge * 0.20 * smoothstep(-0.1, 0.25, d.tone) * nearD * byD);

  let far = 1.0 - exp(-pow(reach / ${f(S.airMetres)}, 1.5));
  let fan = fanFor(ray);
  col = beamLit(col, farBeams(fan));
  col = mix(col, foot, max(far * 0.50, exp(-pow(high * 8.2, 1.8)) * 0.97));
  if (ray.y <= 0.0) { col = foot; }
  col = beamLit(col, nearBeams(fan, ray.y));
  return vec4f(dither(clamp(col + uniforms.stormFlash.rgb, vec3f(0.0), vec3f(1.0))), 1.0);
}
`;

/**
 * The layer's shadow as `celCloud` reads one, in red: a field over a square of ground
 * that stands still, 0.5 on a cloud's outline and more inside it. And in green the
 * BEAMS, as `farBeams` and `nearBeams` read them (`wgsl/haze.ts`): for every way of
 * looking, how much of the air along it the light reaches.
 */
export const STORM_SHADOW = /* wgsl */ `
${DECK}
${OPENED}
#ifdef STORM_LITE
const BEAM_BLUR: f32 = ${f(S.beam.blurLite)};
#else
const BEAM_BLUR: f32 = ${f(S.beam.blur)};
#endif
/** How much light comes down through the sheet at q. */
fn gapAt(q: vec2f) -> f32 {
  let out = q - uniforms.stormEye.xz;
  let away = max(length(out), 1.0);
  let toLight = uniforms.stormSun.xz / max(length(uniforms.stormSun.xz), 1e-4);
  let warm = pow(clamp(dot(out / away, toLight) * 0.5 + 0.5, 0.0, 1.0), ${f(S.hazeFalloff)});
  let high = BASE / sqrt(away * away + BASE * BASE);
  // The great heaps count for less than they do in the picture, or one closes the break and
  // the light goes out for minutes; the curls count for more, and cut it into beams.
  let great = textureSampleLevel(stormTexture, stormTextureSampler, heap(q), BEAM_BLUR).r - 0.5;
  let thick = uniforms.stormShape.x + great * uniforms.stormShape.y * ${f(S.beam.heap)}
    + (textureSampleLevel(stormTexture, stormTextureSampler, body(q), BEAM_BLUR).r - 0.5) * uniforms.stormShape.z
    + (textureSampleLevel(stormTexture, stormTextureSampler, curl(q), BEAM_BLUR).r - 0.5) * ${f(S.beam.curl)}
    + openedAt(high + great * ${f(S.uneven)}, warm);
  return 1.0 - smoothstep(${f(S.beam.thin)}, ${f(S.beam.thick)}, thick);
}
/** The beams under the sheet's gaps, kilometres off, along a way of looking. */
fn farAlong(ray: vec3f, l: vec3f) -> f32 {
  // As far as the sheet, or as the air goes: steps that each stand for as much of it.
  let reach = ${f(S.beam.air)};
  let whole = 1.0 - exp(-min(BASE / max(ray.y, 1e-3), 30000.0) / reach);
#ifdef STORM_LITE
  const STEPS = ${S.beam.stepsLite};
#else
  const STEPS = ${S.beam.steps};
#endif
  var lit = 0.0;
  for (var i = 0; i < STEPS; i++) {
    let s = -reach * log(1.0 - whole * (f32(i) + 0.5) / f32(STEPS));
    lit += gapAt(uniforms.stormEye.xz + ray.xz * s + l.xz / max(l.y, 0.05) * (BASE - s * ray.y));
  }
  lit = lit / f32(STEPS);
  return smoothstep(${f(S.beam.from)}, ${f(S.beam.to)}, lit) * whole;
}
/**
 * The beams that stand on the map: columns down the light, cut out of the tile where it
 * is read at the map's own scale by where each comes to the ground, so one stays at its
 * place while the eye goes by. Gathered along the ray as the fog is, most of it far off.
 */
fn nearAlong(ray: vec3f, l: vec3f) -> f32 {
  let slope = l.xz / max(l.y, 0.05);
  let eye = uniforms.stormEye.xyz;
  let nearest = uniforms.stormSun.w; let deep = uniforms.stormEye.w - nearest;
#ifdef STORM_LITE
  const STEPS = ${S.near.stepsLite};
#else
  const STEPS = ${S.near.steps};
#endif
  var lit = 0.0;
  for (var i = 0; i < STEPS; i++) {
    let p = eye + ray * (nearest + deep * sqrt((f32(i) + 0.5) / f32(STEPS)));
    let key = p.xz - slope * p.y;
    let a = textureSampleLevel(stormTexture, stormTextureSampler, turned(key, 0.8192, 0.5736) / ${f(S.near.tile)} + uniforms.stormNear.xy, ${f(S.near.blur)}).r;
    let b = textureSampleLevel(stormTexture, stormTextureSampler, turned(key, -0.4226, 0.9063) / ${f(S.near.tile * S.near.second)} + uniforms.stormNear.zw, ${f(S.near.blur)}).b;
    lit += 1.0 - smoothstep(${f(S.near.thin)}, ${f(S.near.thick)}, (a - 0.5) * ${f(S.near.group)} + (b - 0.5) * ${f(S.near.cut)});
  }
  // Under a heavy cloud there is less light to stand in them.
  let over = eye.xz + ray.xz * (nearest + deep * 0.66) + slope * BASE;
  return smoothstep(${f(S.near.from)}, ${f(S.near.to)}, lit / f32(STEPS))
    * mix(1.0, ${f(S.near.shaded)}, smoothstep(0.5, 1.1, thickAt(over, 2.0)));
}
fn beams(turn: f32, off: f32, near: bool) -> f32 {
  let l = uniforms.stormSun.xyz;
  let flat = max(length(l.xz), 1e-4);
  let side = vec3f(l.z, 0.0, -l.x) / flat;
  let down = (l * l.y - vec3f(0.0, 1.0, 0.0)) / flat;
  let ray = l * cos(off) + (side * sin(turn) + down * cos(turn)) * sin(off);
  let ahead = 0.5 + 0.5 * cos(off);
  let seen = mix(${f(S.beam.behind)}, 1.0, ahead * ahead) * (1.0 - smoothstep(${f(FAN.span * 0.72)}, ${f(FAN.span)}, off));
  if (near) { return nearAlong(ray, l) * seen; }
  return farAlong(ray, l) * seen;
}
fn stormShadow() -> vec4f {
  let area = uniforms.stormArea;
  let at = fragmentInputs.vAt * 0.5 + 0.5;
  let key = area.xy + at * area.z;
  let toLight = uniforms.stormSun.xyz;
  let q = key + toLight.xz / max(toLight.y, 0.05) * BASE;
  let field = clamp(0.5 + (thickAt(q, 1.0) - uniforms.stormArea.w) * 0.8, 0.0, 1.0);
  let cell = floor(at * ${FAN.side}.0);
  let strip = floor(cell.y / ${FAN.rows}.0);
  let near = strip >= ${FAN.strips}.0;
  let turn = (strip % ${FAN.strips}.0 + cell.x / ${FAN.side - 1}.0) / ${FAN.strips}.0 * 6.2831853 - 3.1415927;
  let off = (cell.y - strip * ${FAN.rows}.0) / ${FAN.rows - 1}.0 * ${FAN.span};
  return vec4f(field, beams(turn, off, near), 0.0, 1.0);
}
`;
