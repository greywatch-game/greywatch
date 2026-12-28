/**
 * wgsl/strokes.ts — Cloud painted in STROKES: long, drawn down one bearing, each with a
 * crisp torn edge to the light and a soft one away from it.
 * Owns: `STROKE_TILE_WGSL` (entry point `main`; two passes, `mode` 0 then 1), one tiling
 * square of them made on the GPU once a session, and `STROKES` (`laid`, `swept`,
 * `sweptBy`, `bankAt`, `coat`), how a sky reads it.
 * Invariants: the square wraps on all four sides; in it u runs ALONG the strokes, drawn out
 * by `strokes.drawnOut`, and v across them; R is how far inside a stroke a place is, about
 * 0, G which way its edge faces (1 to the light, -1 away, 0 where it hardly rises), B the
 * tone it is mixed to, A how an edge there is torn; an edge is torn only BESIDE an edge and
 * by as much as it is steep, or a tear is a speck or a hole in open sky and reads as paint
 * thrown at it.
 * Never: declares a binding a surface reads (its program does); reads a clock (the slides
 * are handed to it).
 */
import { CONFIG } from "../../config";
import { TILE_NOISE } from "./stormTile";

const P = CONFIG.sky.strokes;
const f = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));

/** Sixteen bits a channel: in eight, a slow rise is a flight of steps and an edge across it is a saw. */
export const STROKE_TILE_WGSL = /* wgsl */ `
struct Params { n: u32, mode: u32, toLight: vec2f }
@group(0) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var<storage, read_write> field: array<vec2f>;
@group(0) @binding(2) var<uniform> p: Params;
${TILE_NOISE}
/** x: the strokes themselves. y: how their edges are torn, creased so a tear has points; the sky lays it only beside an edge. */
fn strokes(x0: vec2f) -> vec2f {
  let bend = vec2f(fbm(x0, 3, 3, 0.5, 11u), fbm(x0, 4, 3, 0.5, 23u));
  let x = x0 + bend * vec2f(0.030, 0.040);
  let y = x + vec2f(fbm(x, 13, 2, 0.5, 31u) * 0.022, fbm(x, 15, 2, 0.5, 43u) * 0.008);
  let push = (0.30 - abs(grad(y, 15, 61u))) * 0.014;
  return vec2f(fbm(x + vec2f(0.0, push), 5, 3, 0.33, 1u) * 1.18,
    (0.30 - abs(grad(y, 17, 57u))) * 0.52 + (0.30 - abs(grad(y, 39, 58u))) * 0.32 + (0.30 - abs(grad(y, 83, 59u))) * 0.17);
}
fn at(q: vec2i) -> f32 { let n = i32(p.n); let w = ((q % n) + n) % n; return field[w.y * n + w.x].x; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= vec2u(p.n))) { return; }
  let i = g.y * p.n + g.x; let x = (vec2f(g.xy) + 0.5) / f32(p.n);
  if (p.mode == 0u) { field[i] = strokes(x); return; }
  let q = vec2i(g.xy); var d = vec2f(0.0);
  for (var k = 1; k <= 3; k++) { let r = i32(p.n / 256u) * k;
    d += vec2f(at(q + vec2i(r, 0)) - at(q - vec2i(r, 0)), at(q + vec2i(0, r)) - at(q - vec2i(0, r))) / f32(r); }
  // Along a stroke the square is drawn out, so a slope there is a shallow one.
  d *= vec2f(${f(1 / P.drawnOut)}, 1.0);
  // Where it hardly rises there is no edge to face anywhere: a stroke that barely is one stays soft.
  let faces = -dot(d, p.toLight) / (length(d) + 48.0 / f32(p.n));
  // Torn by as much as it is steep: a tear in a slight rise would go right through it, and is a hole.
  let steep = smoothstep(0.0, 1.0, length(d) * f32(p.n) / 55.0);
  textureStore(dst, g.xy, vec4f(field[i].x, faces, fbm(x, 6, 3, 0.5, 71u), field[i].y * steep));
}
`;

/** For a surface that has `DECK` (`wgsl/stormSky.ts`). */
export const STROKES = /* wgsl */ `
/** A place on the sheet, along the strokes and across them. */
fn laid(p: vec2f) -> vec2f { return vec2f(dot(p, uniforms.strokeAxis.xy), dot(p, vec2f(-uniforms.strokeAxis.y, uniforms.strokeAxis.x))); }
/** The strokes run straight over the map and sweep away to one side past it, so they never all run to one point. */
const FROM: f32 = ${f(P.sweepFrom)};
fn swept(q: vec2f) -> vec2f { return vec2f(q.x, q.y + ${f(P.sweep)} * (sqrt(q.x * q.x + FROM * FROM) - FROM)); }
fn sweptBy(q: vec2f, d: vec2f) -> vec2f { return vec2f(d.x, d.y + ${f(P.sweep)} * d.x * q.x / sqrt(q.x * q.x + FROM * FROM)); }

/** How much thicker or thinner the sheet is at a place, in banks that run as the strokes do: a round one shows through them as a hole. */
fn bankAt(q: vec2f, qx: vec2f, qy: vec2f) -> f32 {
  let k = vec2f(1.0 / (${f(P.banks)} * ${f(P.drawnOut)}), 1.0 / ${f(P.banks)});
  return textureSampleGrad(strokeTexture, strokeTextureSampler, q * k + uniforms.strokeAxis.zw, qx * k, qy * k).b;
}

struct Stroke { by: f32, body: f32, edge: f32, tone: f32 }
/**
 * One coat of strokes, \`wide\` metres to the square, lying where the tile is over \`least\`. An
 * edge is a hair wide where it faces the light and \`soft\` where it faces away, and no tear
 * reaches out further than \`bite\` or in further than a third of it. by: how near an edge of it
 * a place is. body: whether there is paint. edge: the lit rim. tone: its own.
 */
fn coat(q: vec2f, qx: vec2f, qy: vec2f, wide: f32, slide: vec2f, least: f32, soft: f32, bite: f32) -> Stroke {
  let k = vec2f(1.0 / (wide * ${f(P.drawnOut)}), 1.0 / wide);
  let t = textureSampleGrad(strokeTexture, strokeTextureSampler, q * k + slide, qx * k, qy * k);
  // Torn beside an edge and nowhere else: a tear in the open is a splash of paint.
  let calm = t.r - least;
  let h = calm + clamp(t.a * ${f(P.torn)} * exp(-calm * calm * 14.0), -bite * 0.3, bite);
  let hair = clamp(length(vec2f(dpdx(h), dpdy(h))) * 0.7, 0.002, 0.10);
  let hard = smoothstep(-0.05, 0.42, t.g);
  var s: Stroke;
  s.body = smoothstep(-hair, mix(soft, hair, hard), h);
  s.edge = smoothstep(-hair, hair, h) * smoothstep(0.05, 0.48, t.g) * (1.0 - smoothstep(0.0, ${f(P.edge)} * (0.6 + 1.2 * sat(0.5 + t.b)), h));
  s.tone = t.b; s.by = exp(-abs(calm) * 3.4);
  return s;
}
`;
