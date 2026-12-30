/**
 * wgsl/aurora.ts — The northern lights over a moonlit night (`MoonlitSpec.aurora`): bands of
 * glowing air hung over the map, each of them rays of light standing along a winding line.
 * Owns: `AURORA_WGSL` (`auroraAt`), which `wgsl/nightSky.ts` lays behind its cloud.
 * Invariants: **a band is a VOLUME and never a surface.** It has a soft thickness, no lower
 * edge that can be followed from one ray to the next, and gaps: drawn as a thin sheet with a
 * hem it is cloth hung in the sky, however it is coloured. It is walked up through the heights
 * it stands between, and what a step takes of it is the thickness's own integral over that
 * step, so a step never shows. It is light, laid over the sky by screen, and hides no star.
 * Never: declares a binding; reads a clock (the phases and the slide are handed to it).
 */
import { CONFIG } from "../../config";

const A = CONFIG.sky.aurora;
const f = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const W = A.waves;
const WIDEST = W.reduce((sum, wave) => sum + wave.reach, 0);

export const AURORA_WGSL = /* wgsl */ `
#ifdef STORM_LITE
const CLIMB: i32 = ${A.climbLite};
#else
const CLIMB: i32 = ${A.climb};
#endif
const FOOT: f32 = ${f(A.foot)};
const CROWN: f32 = ${f(A.crown)};
const WIDE: f32 = ${f(A.wide)};
const HAZE: f32 = ${f(A.haze.wide)};

/**
 * How far a ray is from the line a band stands on where it is \`t\` km out: along \`d.x\`, across
 * \`d.z\`. A bend shorter than a few steps, \`stride\` km along the band each, is straightened: a
 * step cannot follow it, and what it makes of one is a rung.
 */
fn offAt(d: vec3f, t: f32, off: f32, k: f32, stride: f32) -> f32 {
  let x = t * d.x;
  let p = uniforms.auroraPhase;
  return t * d.z - off - ${f(W[0].reach)} * sin(x * ${f((Math.PI * 2) / W[0].length)} + p.x + k)
    - ${f(W[1].reach)} * (1.0 - smoothstep(${f(W[1].length * 0.2)}, ${f(W[1].length * 0.5)}, stride)) * sin(x * ${f((Math.PI * 2) / W[1].length)} - p.y + k * 2.1)
    - ${f(W[2].reach)} * (1.0 - smoothstep(${f(W[2].length * 0.2)}, ${f(W[2].length * 0.5)}, stride)) * sin(x * ${f((Math.PI * 2) / W[2].length)} + p.z + k * 3.7);
}
/** How much of a thickness lies to one side of a place in it. */
fn sideOf(g: f32) -> f32 { return 0.5 + 0.5 * tanh(g); }
/** What a step from \`g0\` to \`g1\` takes of a band \`wide\` km thick, 1 for one gone straight through. */
fn throughOf(g0: f32, g1: f32, long: f32, wide: f32) -> f32 {
  let a = g0 / wide; let b = g1 / wide;
  let by = b - a;
  // Along it, or nearly: the thickness where the step is, or the quotient is nothing over nothing.
  let c = cosh(clamp((a + b) * 0.5, -8.0, 8.0));
  let share = select((sideOf(b) - sideOf(a)) / by, 0.5 / (c * c), abs(by) < 0.02);
  return share * long / wide;
}

/**
 * Where in a step its light is read, 0..1: nearest the line, and its middle where the step runs
 * along it. The two are one smooth curve: a choice between them flips from one end of the step to
 * the other as the eye's ray passes parallel, and draws a rung across the band at every step.
 */
fn placeOf(g0: f32, g1: f32, wide: f32) -> f32 {
  let by = g1 - g0;
  let even = wide * wide;
  return clamp((0.5 * even - g0 * by) / (by * by + even), 0.0, 1.0);
}

/** One band, \`off\` km from overhead: rgb is its light. */
fn bandOf(d: vec3f, off: f32, k: f32, pixel: f32) -> vec3f {
  var sum = vec3f(0.0);
  // Walked only between foot and crown and inside the widest bend, which most rays are never in:
  // all the steps are spent where there is light.
  const REACH: f32 = ${f(WIDEST + A.haze.wide * 2.5)};
  let across = select(d.z, select(-1e-4, 1e-4, d.z >= 0.0), abs(d.z) < 1e-4);
  let one = (off - REACH) / across; let other = (off + REACH) / across;
  let begin = max(FOOT / d.y, min(one, other));
  let end = min(CROWN / d.y, max(one, other));
  if (end <= begin) { return sum; }
  let long = (end - begin) / f32(CLIMB);
  let stride = long * abs(d.x);
  let size = f32(textureDimensions(strokeTexture).x);
  // Each pixel sets out from its own place in a step, so what a step still shows is grain and not a rung.
  let at0 = fragmentInputs.position.xy;
  var t = begin + long * (fract(52.9829189 * fract(dot(at0, vec2f(0.06711056, 0.00583715)))) - 0.5);
  var g0 = offAt(d, t, off, k, stride);
  for (var i = 0; i < CLIMB; i++) {
    let g1 = offAt(d, t + long, off, k, stride);
    let haze = throughOf(g0, g1, long, HAZE);
    if (haze > 0.004) {
      let band = throughOf(g0, g1, long, WIDE);
      let at = t + long * placeOf(g0, g1, WIDE);
      let hazeUp = (t + long * placeOf(g0, g1, HAZE)) * d.y - FOOT;
      let x = at * d.x;
      let h = at * d.y;
      // Where along it there is light at all: long stretches, gone between them.
      let slow = textureSampleLevel(strokeTexture, strokeTextureSampler, vec2f(k * 0.13 + uniforms.auroraHem.w, x / ${f(A.stretch)}), 3.0).rb;
      let alive = smoothstep(-0.45, 0.30, slow.x + slow.y * 0.6);
      // The rays: great ones, and fine ones in them, blurred by a texel or two so none has an
      // outline — and by as much of the band's length as the step goes through while it is inside
      // it, or a band looked along is a ladder with a rung a step.
      let slant = abs(g1 - g0) / long;
      let over = max(pixel * at, 1.8 * abs(d.x) * min(long, ${f(A.wide * 2.5)} / max(slant, 0.01)));
      let coarse = textureSampleLevel(strokeTexture, strokeTextureSampler,
        vec2f(h * 0.0006 + k * 0.37, x / ${f(A.rays)} + uniforms.auroraHem.w + k * 0.21), max(log2(over / ${f(A.rays)} * size), 2.5));
      let fine = textureSampleLevel(strokeTexture, strokeTextureSampler,
        vec2f(h * 0.0011 + k * 0.71, x / ${f(A.rays * 0.36)} - uniforms.auroraHem.w * 2.0 + k * 0.43), max(log2(over / ${f(A.rays * 0.36)} * size), 2.5));
      let ray = smoothstep(-0.35, 0.55, coarse.r + 0.45 * fine.r);
      // Each stands on its own foot and is as tall as it is bright.
      let up = h - FOOT - ${f(A.ragged)} * (0.5 + coarse.b + 0.6 * fine.b);
      let stands = smoothstep(0.0, ${f(A.soft)}, up) * exp(-max(up, 0.0) / mix(${f(A.tall[0])}, ${f(A.tall[1])}, ray));
      let lit = band * alive * stands * (0.14 + 1.9 * ray * ray);
      let glow = haze * alive * smoothstep(0.0, 40.0, hazeUp) * exp(-max(hazeUp, 0.0) / 60.0) * ${f(A.haze.share)};
      let hue = mix(uniforms.auroraBody.rgb, uniforms.auroraCrown.rgb, smoothstep(${f(A.turns[0])}, ${f(A.turns[1])}, up));
      // The foot's colour is only where a ray burns, and only a blush on it there.
      sum += mix(hue, uniforms.auroraHem.rgb, 0.5 * ray * ray * (1.0 - smoothstep(4.0, 26.0, up))) * lit + uniforms.auroraBody.rgb * glow;
    }
    t += long; g0 = g1;
  }
  return sum;
}

fn auroraAt(ray: vec3f, pixel: f32) -> vec3f {
  if (ray.y < 0.04) { return vec3f(0.0); }
  let way = uniforms.auroraWay.xy;
  let d = vec3f(dot(ray.xz, way), ray.y, dot(ray.xz, vec2f(-way.y, way.x)));
  var sum = vec3f(0.0);
${A.bands.map(([off, share], i) => `  sum += ${f(share)} * bandOf(d, ${f(off)}, ${f(i + 0.7)}, pixel);`).join("\n")}
  sum *= uniforms.auroraBody.w * smoothstep(0.04, 0.20, ray.y);
  return sum / (1.0 + 0.7 * max(sum.r, max(sum.g, sum.b)));
}
`;
