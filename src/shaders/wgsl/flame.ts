/**
 * wgsl/flame.ts — The FIRE as plain strings our renderer assembles
 * (`render/flameProgram.ts`): the drawing of a flame, a burning pool and an
 * ember, and their bloom under `GLOW_MASK`.
 * Owns: `FLAME_SHARED` (the hash, the value noise and the drawn clock),
 * `FLAME_FIELD` (`flameHeat` and `poolHeat`: how hot a point of the drawing
 * is), `FLAME_VERTEX` (`flameVertex`: a sheet stood up facing the eye) and
 * `FLAME_SURFACE` (`flameSurface`: the heat cut into the fire's five inks).
 * Invariants: a body DECLARES NOTHING (`wgsl/chunks.ts`' rule): it reads
 * `uniforms.<name>`, `vertexInputs.<name>` and `fragmentInputs.<name>` and
 * writes `vertexOutputs.<name>`. `uniforms.world`, `uniforms.burn` and the
 * bloom are the instance's. The mask is drawn by the same vertex stage, so its
 * LEQUAL test ties against the depth the fire wrote. The one DERIVATIVE is
 * taken where the layers' branches have met again (WGSL defines one only in
 * uniform control flow, and the layer is a varying). It writes the frame's
 * opaque alpha. The vertex vocabulary is `world/flame.ts`'s and the two must
 * agree.
 * Never: imports Babylon; declares a binding.
 * Contract: `docs/rendering.md`, "Fire", and `docs/grenades.md`.
 */

/** What both stages call: the hash, the value noise, and the clock the SHAPE runs on. */
export const FLAME_SHARED = /* wgsl */ `
fn hashU(x: u32) -> u32 {
  let v = x * 747796405u + 2891336453u;
  let w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (w >> 22u) ^ w;
}
fn hash3(i: vec3f) -> f32 {
  let q = bitcast<vec3<u32>>(vec3<i32>(i));
  return f32(hashU(q.x ^ hashU(q.y ^ hashU(q.z)))) / 4294967295.0;
}
fn vnoise(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash3(i), hash3(i + vec3f(1.0, 0.0, 0.0)), u.x);
  let b = mix(hash3(i + vec3f(0.0, 1.0, 0.0)), hash3(i + vec3f(1.0, 1.0, 0.0)), u.x);
  let c = mix(hash3(i + vec3f(0.0, 0.0, 1.0)), hash3(i + vec3f(1.0, 0.0, 1.0)), u.x);
  let d = mix(hash3(i + vec3f(0.0, 1.0, 1.0)), hash3(i + vec3f(1.0, 1.0, 1.0)), u.x);
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
}

// The clock the SHAPE runs on: stepped at motion.x frames a second, or smooth
// at 0. The embers read uniforms.time directly.
fn drawnClock() -> f32 {
  let fps = uniforms.motion.x;
  return select(uniforms.time, floor(uniforms.time * fps) / max(fps, 1.0), fps > 0.0);
}
`;

/**
 * How hot a point is, 0 being out. A flame is four TONGUES off one narrow root,
 * the middle ones tallest, each a long taper that surges and sinks on its own,
 * and two TIPS at a time torn off them, climbing on past the top and burning
 * out alone. A smooth union joins them, which is what necks as two shapes
 * part, and one climbing draught bends them all, so a flame leans as a whole.
 * It is drawn for a sheet about three times as tall as it is wide
 * (`world/flame.ts`' `SLENDER`): on a squatter one it is a squashed mound.
 */
export const FLAME_FIELD = /* wgsl */ `
fn heatUnion(a: f32, b: f32, k: f32) -> f32 {
  let h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}

// x across the sheet in half-widths, y up it in heights.
fn flameHeat(x: f32, y: f32, seed: f32, clock: f32) -> f32 {
  let climb = uniforms.licks.x;
  let fine = vnoise(vec3f(x * 1.6 + seed, y * 4.2 - clock * climb * 1.7, clock * 0.6)) - 0.5;
  // The draught all of it leans in: one long bend, climbing.
  let sway = (vnoise(vec3f(y * 2.1 - clock * climb, seed, clock * 0.3)) - 0.5) * uniforms.motion.z * y;
  let px = x - sway + fine * uniforms.motion.w * y;
  var heat = -1.0;
  // Four tongues off one narrow root, the middle one tallest, each surging.
  for (var i = 0; i < 4; i++) {
    let fi = f32(i);
    let a = hash3(vec3f(seed, fi, 5.0));
    let off = (fi - 1.5) / 1.5;
    let surge = 0.5 + 0.5 * sin(clock * (2.6 + 1.7 * a) + a * 40.0);
    let tall = (0.86 - 0.4 * abs(off)) * (0.72 + 0.5 * surge);
    let u = y / tall;
    if (u > -0.05 && u < 0.995) {
      let v = max(u, 0.0);
      let own = sin(v * 3.4 - clock * climb * 2.3 + a * 40.0) * 0.3 * v;
      let line = off * (0.3 + 0.24 * v) + (a - 0.5) * 0.35 * v + own;
      let w = 0.36 * (1.0 + 0.7 * v) * pow(1.0 - v, 0.9);
      heat = heatUnion(heat, max((1.0 - abs(px - line) / w) * (1.0 - 0.66 * v), -1.0), 0.2);
    }
  }
  // Two tips torn off at a time, climbing on past the top and burning out.
  for (var i = 0; i < 2; i++) {
    let fi = f32(i);
    let ph = clock * uniforms.licks.y + fi * 0.5 + hash3(vec3f(seed, fi, 9.0)) * 0.3;
    let life = fract(ph);
    let r = hash3(vec3f(seed + 3.0, fi, floor(ph)));
    let len = mix(0.36, 0.17, life);
    let u = (y - mix(0.32, 0.8, life)) / len;
    if (u > 0.005 && u < 0.985) {
      let w = 0.62 * (1.0 - 0.6 * life) * sqrt(u) * pow(1.0 - u, 1.1);
      let line = (r - 0.5) * 0.8 + (r - 0.5) * 0.7 * u * u;
      heat = heatUnion(heat, max((1.0 - abs(px - line) / w) * (0.7 - 0.5 * life), -1.0), 0.2);
    }
  }
  let teeth = vnoise(vec3f(x * 5.0 - seed, seed, clock * 1.3));
  return min(heat, (y - 0.005 - 0.1 * x * x - teeth * teeth * 0.09) * 8.0);
}

// The burning floor: petrol alight in drifting patches with bare ground
// between them, and a broken line at its edge, which is the edge of what burns.
// Cooler than the flames on it and never whole, or it reads as a drawn ring. at: metres off the fire's middle; reach: metres to the edge on
// this bearing; burn: how far it has spread (x) and how much is left (y).
fn poolHeat(at: vec2f, reach: f32, burn: vec2f, seed: f32, clock: f32) -> f32 {
  let slow = vnoise(vec3f(at * 1.5 + seed, clock * 0.55));
  let quick = vnoise(vec3f(at * 4.6 - seed, clock * 1.5));
  // Its edge wanders in bays, never past the reach but by a lick.
  let e = length(at) / max(reach, 0.01) + (quick - 0.5) * 0.1 + slow * 0.14;
  let left = clamp(burn.y, 0.0, 1.0);
  let patches = (slow * 0.62 + quick * 0.38 - mix(0.78, 0.53, left)) * 2.4;
  let line = (1.0 - abs(e - 0.95) / 0.09) * 0.4 - (0.62 - quick) * 0.7 - (1.0 - left) * (0.3 + slow);
  // Nothing past the front as it runs out from where the bottle broke.
  let front = (min(burn.x * 1.2, 1.04) - e) * 6.0;
  return min(max(patches, line), front);
}
`;

/**
 * The vertex stage. A FLAME is a sheet stood on its root, turned to the eye
 * and leaned back under one looking down, or it would be seen edge-on from a
 * roof; an EMBER is a small one carried up out of the bed; the POOL lies where
 * its floor was found; the bounds marker has no area.
 */
export const FLAME_VERTEX = /* wgsl */ `
fn flameVertex() {
  let root = (uniforms.world * vec4f(vertexInputs.position, 1.0)).xyz;
  // uv.x: layer + 4 * right + 8 * top, and a seed in the fraction.
  // uv.y: a sheet's height and half-width in millimetres, h * 2048 + w.
  let code = u32(max(vertexInputs.uv.x, 0.0));
  let layer = code & 3u;
  let side = f32((code >> 2u) & 1u) * 2.0 - 1.0;
  let top = f32((code >> 3u) & 1u);
  let own = fract(vertexInputs.uv.x);
  // Where it stands is half its seed, so no two fires in a street burn alike.
  let seed = floor(own * 97.0) + floor(fract(dot(root.xz, vec2f(0.137, 0.269))) * 211.0);
  var p = root;
  var draw = vec2f(0.0);
  var reach = 0.0;

  if (layer == 2u) {
    reach = vertexInputs.uv.y;
  } else if (layer < 2u) {
    let dims = u32(max(vertexInputs.uv.y, 0.0));
    let h = f32(dims >> 11u) * 0.001;
    let w = f32(dims & 2047u) * 0.001;
    // How far this one has caught and how far it has died: the fire runs out
    // from its middle, and goes out here and there, the rim first.
    let out = clamp(length(vertexInputs.position.xz) / uniforms.spread, 0.0, 1.0);
    let caught = clamp((uniforms.burn.x - out * 0.55) / 0.45, 0.0, 1.0);
    let left = clamp((uniforms.burn.y - (0.35 * out + 0.65 * own) * 0.6) / 0.4, 0.0, 1.0);
    let k = caught * (2.0 - caught) * left;

    let away = uniforms.camPos - (root + vec3f(0.0, h * 0.4, 0.0));
    let e = away / max(length(away), 0.001);
    let flat2 = length(e.xz);
    let right = select(vec3f(1.0, 0.0, 0.0), vec3f(e.z, 0.0, -e.x) / max(flat2, 1e-5), flat2 > 1e-4);
    let tilt = smoothstep(0.15, 0.95, e.y);
    let up = normalize(mix(vec3f(0.0, 1.0, 0.0), cross(e, right), tilt));
    if (layer == 0u) {
      draw = vec2f(side * 1.4, top * 1.1 - 0.02);
      p = root + right * (draw.x * w * sqrt(k)) + up * (draw.y * h * k * (1.0 - 0.15 * tilt));
      let lean = uniforms.windDir * (uniforms.motion.y * h * k * top);
      p = vec3f(p.x + lean.x, p.y, p.z + lean.y);
    } else {
      let phase = fract(own * 7.31);
      let life = fract(uniforms.time * uniforms.embers.y * (0.7 + 0.6 * own) + phase);
      let swirl = own * 40.0 + life * 5.0;
      let d = uniforms.embers.z * h;
      let drift = vec2f(sin(swirl), cos(swirl * 1.3)) * d * life + uniforms.windDir * d * 2.0 * life * life;
      let r = uniforms.embers.w * (1.0 - life) * k;
      draw = vec2f(side, top * 2.0 - 1.0);
      p = root + vec3f(drift.x, life * uniforms.embers.x * h, drift.y)
        + right * (draw.x * r) + up * (draw.y * r * uniforms.licks.z);
      reach = life;
    }
  }

  vertexOutputs.vPosW = p;
  vertexOutputs.vDraw = draw;
  vertexOutputs.vFloor = vec3f(vertexInputs.position.xz, reach);
  vertexOutputs.vKind = vec2f(f32(layer), seed);
  vertexOutputs.vBurn = uniforms.burn.xy;
  vertexOutputs.position = uniforms.viewProjection * vec4f(p, 1.0);
}
`;

/**
 * The pixel: the heat banded hard into the fire's five inks, coolest at the
 * edge, fogged as the cel shader fogs. Under `GLOW_MASK`, the bloom a band is
 * worth: the heart blooms and a red lick barely does, or the bands wash to one
 * yellow.
 */
export const FLAME_SURFACE = /* wgsl */ `
#include<celHaze>
fn flameSurface() -> vec4f {
  let kind = fragmentInputs.vKind.x;
  let seed = fragmentInputs.vKind.y;
  let q = fragmentInputs.vDraw;
  let clock = drawnClock();
  var heat: f32;
  if (kind < 0.5) {
    heat = flameHeat(q.x, q.y, seed, clock);
  } else if (kind < 1.5) {
    // An ember is a stroke pointed at both ends, and cools as it climbs.
    heat = select(-1.0, 1.0 - fragmentInputs.vFloor.z, abs(q.x) + abs(q.y) < 1.0);
  } else {
    heat = poolHeat(fragmentInputs.vFloor.xy, fragmentInputs.vFloor.z, fragmentInputs.vBurn, seed, clock);
  }
  // One pen width of heat, in screen pixels: capped, or a fire far off is all line.
  let pen = min(fwidth(heat) * 1.3, 0.05);
  if (heat < 0.06) { discard; }

  var col = uniforms.coreColor;
  var glow = 0.9;
  if (kind > 0.5 && kind < 1.5) {
    if (heat < 0.4) {
      col = uniforms.midColor;
      glow = 0.45;
    } else if (heat < 0.7) {
      col = uniforms.hotColor;
      glow = 0.7;
    }
  } else if (heat < 0.06 + pen) {
    col = uniforms.charColor;
    glow = 0.05;
  } else if (heat < 0.17) {
    col = uniforms.deepColor;
    glow = 0.2;
  } else if (heat < select(0.44, 0.6, kind > 1.5)) {
    col = uniforms.midColor;
    glow = 0.4;
  } else if (heat < 0.73 || kind > 1.5) {
    col = uniforms.hotColor;
    glow = 0.6;
  }

#ifdef GLOW_MASK
  let glowColor = fragmentInputs.vGlow;
  return vec4f(glowColor.rgb * glow, glowColor.a);
#else
  let dist = distance(fragmentInputs.vPosW, uniforms.camPos);
  let f = clamp((dist - uniforms.fogParams.x) / max(0.001, uniforms.fogParams.y - uniforms.fogParams.x), 0.0, 1.0);
  col = mix(col, hazeToward(fragmentInputs.vPosW - uniforms.camPos), f * f);
  // Opaque, so it writes what every opaque surface writes into the frame's
  // translucent-coverage channel — 0 for the frame.
  return vec4f(col, uniforms.opaqueAlpha);
#endif
}
`;
