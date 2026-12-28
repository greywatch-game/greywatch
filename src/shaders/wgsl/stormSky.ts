/**
 * wgsl/stormSky.ts — A storm: one heavy, broken layer of cloud over the whole
 * map, drawn whole for every pixel of sky on every frame (`render/StormSkyDraw.ts`).
 * The layer is read out of a noise tile (`wgsl/stormTile.ts`) at four sizes.
 * Owns: `STORM_VERTEX`, `STORM_SURFACE` (`stormSurface`, the sky) and
 * `STORM_SHADOW` (`stormShadow`, the layer's shadow in `celCloud`'s key space, and the
 * two fans of beams `wgsl/haze.ts` reads).
 * Invariants: the layer is a sheet over the MAP, slid by the wind and asked where
 * the pixel's ray meets it, so nothing is repainted, faded or stepped, and its
 * shadow, its beams and its picture are one function of one place;
 * the sky's foot is `hazeToward`, which is what the world fogs to; the alpha is 1,
 * as the dome's was, so the ink draws no line on it.
 * `STORM_LITE` is the phone's: the same sheet, palette and drift in fewer taps.
 * Never: declares a binding; reads a clock (the slide is handed to it).
 */
import { CONFIG } from "../../config";
import { FAN } from "./haze";

const S = CONFIG.sky.storm;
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

export const STORM_SURFACE = /* wgsl */ `
#include<celHaze>
${OPENED}
#include<celDither>
${DECK}

fn stormSurface() -> vec4f {
  let at = fragmentInputs.vAt;
  let ray = normalize(uniforms.stormForward.xyz + uniforms.stormRight.xyz * at.x + uniforms.stormUp.xyz * at.y);
  let high = max(ray.y, 0.0);
  let toLight = uniforms.stormSun.xyz;
  let sun = max(dot(ray, toLight), 0.0);
  let foot = hazeBase(ray);
  let level = ray.xz / max(length(ray.xz), 1e-4);
  let warm = pow(clamp(dot(level, uniforms.hazeBearing.xy) * 0.5 + 0.5, 0.0, 1.0), uniforms.hazeBearing.z);

  // Straight up the layer is nearest and shows its finest detail: lower down it would only be noise.
  let over = smoothstep(0.55, 0.92, high);

  // Where the ray meets the sheet, and how much of the sheet a pixel covers.
  let up = normalize(vec3f(ray.x, max(ray.y, 0.006), ray.z));
  let reach = shell(up.y, BASE);
  let p0 = up.xz * reach + uniforms.stormEye.xz;
  let px = dpdx(p0); let py = dpdy(p0);

  // through: how much light has come down through the cloud, 0..1. cover: whether
  // there is cloud. rake: how the light falls across its underside.
  var through: f32; var cover: f32; var rake: f32; var heart = 0.0;
  let great = textureSampleGrad(stormTexture, stormTextureSampler, heap(p0), px / (TILE * ${f(S.heapScale)}), py / (TILE * ${f(S.heapScale)})).r - 0.5;
  let heaps = great * uniforms.stormShape.y + uniforms.stormShape.x + openedAt(high + great * ${f(S.uneven)}, warm);
  // Up the ray through the band the lumps hang in, soft edge over soft edge: a lump
  // stands in front of what is behind it, which is all the depth the layer has.
#ifdef STORM_LITE
  const STEPS = ${S.sagStepsLite};
#else
  const STEPS = ${S.sagSteps};
#endif
  let slope = up.xz / max(up.y, 0.03) * mix(0.55, 1.0, smoothstep(0.05, 0.3, up.y)) * ${f(S.sag)};
  let texel = max(max(min(length(px), length(py)), 1.0), length(slope) / f32(STEPS) * 0.35);
  let lod = log2(texel * f32(textureDimensions(stormTexture).x) / TILE);
  let slant = ${f(S.dense)} * (1.0 + ${f(S.slant)} * length(slope) / ${f(S.sag)}) / f32(STEPS);
  var left = 1.0; var mass = 0.0; var lean = 0.0; var rise = 0.0;
  for (var i = 0; i < STEPS; i++) {
    let z = (f32(i) + 0.5) / f32(STEPS);
    let s = textureSampleLevel(stormTexture, stormTextureSampler, body(p0 - slope * (1.0 - z)), lod);
    let m = heaps + (s.r - 0.5) * uniforms.stormShape.z;
    let inside = sat((z - 1.0 + m * ${f(S.hang)}) / ${f(S.soft)});
    let o = left * (1.0 - exp(-inside * inside * slant));
    mass += o * m; lean += o * (s.g - 0.5); rise += o * z; left -= o;
  }
  let roof = textureSampleGrad(stormTexture, stormTextureSampler, body(p0), px / TILE, py / TILE).rg - 0.5;
  mass += left * (heaps + roof.r * uniforms.stormShape.z); lean += left * roof.g; rise += left;
  // Its detail: smooth inside a cloud and torn along its edge. The fine readings lie on
  // the layer and not on the lumps, whose steep sides would comb them into lines.
  let p = p0 - slope * (1.0 - rise);
  let b = textureSampleGrad(stormTexture, stormTextureSampler, body(p), px / TILE, py / TILE).rgb - 0.5;
  let w = textureSampleGrad(stormTexture, stormTextureSampler, wisp(p0), px / (TILE * ${f(S.wispScale)}), py / (TILE * ${f(S.wispScale)})).rgb - 0.5;
#ifdef STORM_LITE
  let c = vec3f(0.0);
#else
  let c = textureSampleGrad(stormTexture, stormTextureSampler, curl(p0), px / (TILE * ${f(S.curlScale)}), py / (TILE * ${f(S.curlScale)})).rgb - 0.5;
#endif
  mass = mix(mass, heaps + b.r * uniforms.stormShape.z, 0.1) + c.r * mix(0.13, 0.42, over);
  let edge = 1.0 - sat(abs(mass - 0.1) * 1.8);
  let thick = mass + (w.r * mix(0.52, 0.70, over) + c.b * mix(0.34, 0.45, over) + w.b * mix(0.24, 0.35, over)) * uniforms.stormShape.w * (0.12 + 1.35 * edge);
  rake = (mix(lean, b.g, 0.1) + c.g * mix(0.24, 0.6, over) + w.g * mix(0.06, 0.3, over)) * ${f(S.rake)};
  through = exp(-max(thick, 0.0) * ${f(S.absorb)});
  cover = smoothstep(-0.06, 0.14, thick);
  heart = smoothstep(0.1, -0.45, mass);

  // The tones: slate where it is thick, pale where it is thin, gold low down and
  // under the light.
  let low = 1.0 - smoothstep(0.03, 0.42, high);
  let x = sat(through * (0.86 + 0.34 * pow(sun, 4.0)) - 0.05 + rake * (0.62 + 0.38 * through));
  let gold = low * (0.30 + 0.70 * warm);
  let dark = mix(uniforms.stormDark.rgb, uniforms.stormDarkLow.rgb, gold);
  let mid = mix(uniforms.stormMid.rgb, uniforms.stormMidLow.rgb, gold);
  let bright = mix(uniforms.stormBright.rgb, uniforms.stormBrightLow.rgb, sat(low * (0.35 + 0.65 * warm) + pow(sun, 3.0)));
  var col = mix(dark, mid, pow(sat(x * 2.0), 1.25));
  col = mix(col, bright, smoothstep(0.46, 0.98, x));
  if (cover < 1.0) {
    // A break is the deep gold of the light at its rim and nearly white at its heart.
    var open = mix(mix(uniforms.stormRim.rgb, uniforms.stormBrightLow.rgb, heart), uniforms.stormOpen.rgb, smoothstep(0.03, 0.42, high));
    open = mix(open, mix(uniforms.stormRim.rgb, bright, 0.35 + 0.65 * heart), sat(0.75 * pow(sun, 4.0)));
    col = mix(open, col, cover);
  }

  // Air: the far sheet goes into the haze, and the light stands in what is left.
  let far = 1.0 - exp(-pow(reach / ${f(S.airMetres)}, 1.5));
  // Far beams, then the mist they come down into, then the beams that stand in the mist.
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
