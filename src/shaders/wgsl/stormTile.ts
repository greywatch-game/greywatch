/**
 * wgsl/stormTile.ts — One tiling square of storm deck, made on the GPU once a
 * session: what the layer's great heaps, its shadow and its beams (`wgsl/stormSky.ts`)
 * and a night's cloud (`wgsl/nightSky.ts`) are read out of.
 * Owns: `STORM_TILE_WGSL` (entry point `main`; two passes, `mode` 0 then 1), and `TILE_NOISE`.
 * Invariants: every octave's lattice wraps at the tile's edge, so the square meets
 * itself on all four sides; R is how thick the deck is, G how a low light rakes it
 * (0.5 is level), B its wisps, each about 0.5.
 * Never: reads a clock or a random number: two machines make one tile.
 */
/** Gradient noise that wraps after `f` cells, and octaves of it: what the strokes' tile is made of too (`wgsl/strokes.ts`). */
export const TILE_NOISE = /* wgsl */ `
fn h2(q: vec2i, per: i32, k: u32) -> vec2f {
  let w = vec2u(((q % per) + per) % per);
  var v = vec3u(w, k) * vec3u(1664525u, 1013904223u, 2654435761u)
    + vec3u(w.y * 374761393u, w.x * 668265263u, k * 977u);
  v = v ^ (v >> vec3u(16u)); v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u)); v.x += v.y * v.z; v.y += v.z * v.x;
  return vec2f(v.xy & vec2u(0xffffffu)) / 16777215.0;
}
fn grad(x: vec2f, f: i32, k: u32) -> f32 {
  let s = x * f32(f); let c = vec2i(floor(s)); let r = fract(s);
  let u = r * r * r * (r * (r * 6.0 - 15.0) + 10.0);
  let g = array<vec2i, 4>(vec2i(0, 0), vec2i(1, 0), vec2i(0, 1), vec2i(1, 1));
  var a: array<f32, 4>;
  for (var i = 0; i < 4; i++) {
    let t = h2(c + g[i], f, k).x * 6.2831853;
    a[i] = dot(vec2f(cos(t), sin(t)), r - vec2f(g[i]));
  }
  return mix(mix(a[0], a[1], u.x), mix(a[2], a[3], u.x), u.y) * 1.5;
}
fn fbm(x: vec2f, f: i32, n: i32, g: f32, k: u32) -> f32 {
  var s = 0.0; var a = 1.0; var q = f;
  for (var i = 0; i < n; i++) { s += grad(x, q, k + u32(i)) * a; a *= g; q *= 2; }
  return s;
}
`;

export const STORM_TILE_WGSL = /* wgsl */ `
struct Params { n: u32, mode: u32, toLight: vec2f }
@group(0) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var<storage, read_write> field: array<vec2f>;
@group(0) @binding(2) var<uniform> p: Params;

${TILE_NOISE}
fn cell(x: vec2f, f: i32, k: u32) -> f32 {
  let s = x * f32(f); let c = vec2i(floor(s)); let r = fract(s); var d = 1.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let o = vec2i(i, j); let v = vec2f(o) + h2(c + o, f, k) - r; d = min(d, dot(v, v));
  } }
  return 1.0 - d;
}
fn puff(x: vec2f, f: i32, n: i32, g: f32, k: u32) -> f32 {
  var s = 0.0; var a = 1.0; var t = 0.0; var q = f;
  for (var i = 0; i < n; i++) { s += cell(x, q, k + u32(i)) * a; t += a; a *= g; q *= 2; }
  return s / t;
}
// Heaps bent by their own larger shapes, and round lobes standing on round lobes:
// the curl and the swell a cloud has and plain noise has not.
fn deck(x0: vec2f) -> vec2f {
  let w1 = vec2f(fbm(x0, 4, 3, 0.5, 11u), fbm(x0, 4, 3, 0.5, 23u)); let x1 = x0 + w1 * 0.013;
  let w2 = vec2f(fbm(x1, 18, 2, 0.5, 31u), fbm(x1, 18, 2, 0.5, 43u)); let x = x1 + w2 * 0.0016;
  let a = fbm(x1, 5, 5, 0.5, 1u); let b = puff(x, 9, 7, 0.48, 57u);
  return vec2f(a * 0.50 + (b - 0.70) * 1.35,
    fbm(x + w2 * 0.0015, 32, 5, 0.58, 71u) * 0.40 + (puff(x, 44, 4, 0.55, 87u) - 0.72) * 0.9);
}
fn at(q: vec2i) -> f32 {
  let n = i32(p.n); let w = ((q % n) + n) % n;
  return field[w.y * n + w.x].x;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= vec2u(p.n))) { return; }
  let i = g.y * p.n + g.x;
  if (p.mode == 0u) { field[i] = deck((vec2f(g.xy) + 0.5) / f32(p.n)); return; }
  // Thinner toward the light is a lit flank and thicker a shaded one, asked near and far.
  let q = vec2i(g.xy); let c = field[i]; let u = f32(p.n) / 2048.0;
  var r = 0.0;
  for (var k = 0; k < 6; k++) {
    let far = 4.0 * pow(1.7, f32(k));
    r += (c.x - at(q + vec2i(round(p.toLight * u * far)))) * inverseSqrt(far);
  }
  textureStore(dst, g.xy, vec4f(clamp(c.x * 0.5 + 0.5, 0.0, 1.0),
    clamp(r * 2.17 + 0.5, 0.0, 1.0), clamp(c.y * 0.5 + 0.5, 0.0, 1.0), 1.0));
}
`;
