/**
 * wgsl/chunks.ts — The WGSL BODIES every surface shares, as plain strings our
 * renderer includes (`src/render/`, which assembles them by name). Babylon's
 * did too (`wgsl/includes.ts` registered each under its name) until
 * `BABYLON_EXIT.md` X6.1c deleted the cel program's Babylon declarations.
 * Owns: `WGSL_CHUNKS`, the one table of shared shader text — `celBand`,
 * `celCloud`, `celShadow`, `celGi`, `celProbe`, `celProbeBox`, `celDither`,
 * `celSurface` (the fragment), `celWall` (the relief on a wall, the fragment's) and
 * `celVertex` (the vertex stage) — and the
 * compile-time literals the bodies are written with.
 * Invariants: **a body DECLARES NOTHING** — no `uniform`, no `varying`, no
 * texture or sampler — because the PROGRAM declares, as data
 * (`render/wgsl/assemble.ts`; it was the rule while Babylon declared the
 * same bodies in its own dialect too, until X6.1c); a body reads a uniform as
 * `uniforms.<name>`, an input as `fragmentInputs.<name>` (a vertex body:
 * `vertexInputs.<name>`, writing `vertexOutputs.<name>`) and a texture by its
 * own name, the spelling the assembly resolves. The directives in a body are
 * `#include<cel…>` and the `#ifdef` family over a variant's defines, and
 * nothing else — the subset `render/wgsl/preprocess.ts` implements.
 * Never: imports Babylon (`src/render/` imports this, and the build gate
 * walks it); declares a binding; is copied — a program that needs a body
 * includes this one.
 * Contract: `docs/rendering.md`, "Hand-written WGSL".
 *
 * WHY ONE COPY. A body in two copies drifts, and the failure is silent: one
 * program draws a wall a band warmer than another and nothing anywhere says
 * so. What a program states for itself is only what a body READS, and a name
 * it forgot is a loud failure — an assembly error (as it was a WGSL error
 * where Babylon compiled, while it did) — rather than a quiet difference in
 * the picture.
 */
import { CONFIG } from "../../config";
import { SHADOW_MIDDLE } from "../../core/shadowWindow";
import { DITHER_WGSL } from "../Dither";
import { CEL_HAZE } from "./haze";
import { CEL_SURFACE } from "./celSurface";
import { CEL_WALL } from "./celWall";
import { CEL_VERTEX } from "./celVertex";

/**
 * `CONFIG.graphics.shadows.edgeFade`, interpolated into `celShadow` below as a
 * WGSL literal rather than reaching the shader as a uniform.
 *
 * **`shadowParams` is a vec4 with all four slots spoken for** (bias, darkness,
 * normal offset, tap radius), and widening it is not the small change it
 * looks like: every consumer's frame block lays it out (`render/frame.ts`),
 * and a field that moves moves the offsets of everything after it. This
 * number never varies — not per map,
 * not per frame, not per material — so a compile-time literal is what it
 * actually is, and it costs no binding at all.
 *
 * Clamped away from 0 because it is `smoothstep`’s far edge and the two edges
 * may not be equal, and emitted through `toFixed` because WGSL is typed and a
 * whole number would reach the shader as an integer literal. See the config
 * field for why the floor reads as no ramp.
 */
const EDGE_FADE = Math.max(CONFIG.graphics.shadows.edgeFade, 1e-4);
/** How many PIXELS the shadow edge is cut across — see `shadowTap`. */
const SHADOW_EDGE_PX = CONFIG.graphics.shadows.edgePixels;

/** The steepest a receiver is taken to lean away from the light — see `shadowLean`. */
const SHADOW_LEAN = CONFIG.graphics.shadows.leanMax;

/**
 * The hard-band quantizer, shared verbatim by every surface shader in the game.
 *
 * It was three identical copies — cel, grass and water — which was harmless
 * only because nobody had ever changed it. `celShadow` below is the one that
 * made sharing necessary rather than tidy, and the two travel together: a band
 * function that disagreed between the three would put a different terminator on
 * a wall, the grass in front of it and the water beside it.
 *
 * **A consumer owes `#define DISABLE_UNIFORMITY_ANALYSIS`.** `fwidth` is a
 * derivative, and WGSL's uniformity analysis rejects a derivative reached
 * through control flow it cannot prove uniform — which is what a point-light
 * loop is. There is nothing else to say here: a derivative IS what was meant,
 * so unlike a texture fetch there is no explicit-LOD form to reach for
 * instead.
 */
export const CEL_BAND = `
// Quantizes a 0..1 diffuse term into hard bands, smoothstepping across each
// edge so the terminator reads as a hard line without aliasing.
//
// **The transition is at least one PIXEL wide, and the fixed 0.15 it used to be
// is only the floor.** A band edge is a hard edge with no geometry behind it,
// so nothing in the pipe antialiases it: FXAA works on luminance contrast and
// these are low-contrast interior edges, and there is no MSAA (the only thing
// drawn to the default framebuffer is FXAA's own quad). That was harmless while
// the normal driving ndl was a facet normal — a wall's band index moves a
// thousandth of a band per pixel and one edge crosses the whole face. It stops
// being harmless the moment a BUMP map drives it: the relief puts a terminator
// around every grain, thousands of them per screen, each one aliasing on its
// own. Measured against a 4x supersampled reference of the same frame, the
// valley floor's near ground went from 1.8% of pixels off-reference to 10.3%
// when it gained a height map — and the whole of that difference was here.
//
// fwidth(x) is how fast the band index moves per pixel, so widening the
// smoothstep to it makes the edge exactly resolvable and no wider. Where the
// index moves slowly — every wall, roof and flat face in the game — it is below
// the authored 0.15 and nothing changes at all. Clamped at 0.5 because half a
// cell either side already spans the whole band: past that the quantization
// would invert rather than soften, and what it degrades to instead is smooth
// shading, which is the correct answer for a surface whose bands can no longer
// be drawn.
fn band(ndl: f32, steps: f32) -> f32 {
  let x = ndl * steps;
  let w = clamp(fwidth(x), 0.15, 0.5);
  return min((floor(x) + smoothstep(0.5 - w, 0.5 + w, fract(x))) / steps, 1.0);
}
`;

/**
 * `celCloud` — the CLOUDS' shadow on the ground: the field the sky's own pass
 * draws every frame (`wgsl/stormSky.ts`, `STORM_SHADOW`) and the two ways of
 * reading it. Included by `celShadow`, so every consumer of that owes its names
 * too — they are in the frame's block and textures (`render/frame.ts`) — and by
 * `Volumetrics`, which lists them itself.
 *
 * **A lookup and not a shadow map**, because a cloud is kilometres away and
 * what it hides is the SKY: the field is laid in KEY space, where a point's key
 * is where its ray toward the light crosses y = 0, so one 2D texture answers
 * for a roof and the street under it alike. What is stored is a FIELD, 0.5 on a
 * cloud's outline and rising inside, and not coverage: a texel is metres across,
 * and coverage would be a staircase at its scale. RED alone: the beams are in
 * the green (`wgsl/haze.ts`).
 *
 * **It MINS with the other shadows and never multiplies**: a wall's shadow
 * under a cloud's is the same shade as either alone, because either is enough
 * to take the key away, and `w` — how lit a point inside a cloud's shadow is —
 * is a floor at or above the maps' own darkness.
 */
export const CEL_CLOUD = `
// ---- THE CLOUDS' SHADOW ----

// x: how far inside a cloud's shadow p is — the field less its 0.5
// outline, positive inside. y: 1 over the field, falling to 0 over its last
// twentieth, so a shadow runs out at the edge of what is known rather than
// being cut off there by a straight line. Branch-free and derivative-free, so
// the air's march can call it from a loop.
fn cloudShadowAt(p: vec3f) -> vec2f {
  let key = p.xz - uniforms.cloudShadowRay.xy * p.y;
  let uv = (key - uniforms.cloudShadow.xy) * uniforms.cloudShadow.z;
  let field = textureSampleLevel(cloudShadowMap, cloudShadowMapSampler, uv, 0.0).r - 0.5;
  let edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  return vec2f(field, smoothstep(0.0, 0.05, edge));
}

// How lit a SURFACE is by the clouds: 1 in the open, cloudShadow.w inside a
// cloud's shadow, and the outline a PENUMBRA cloudShadowRay.w wide in the
// field — a cloud's edge is thinning vapour, so its shadow fades in over tens
// of metres rather than cutting — never narrower than one pixel, so a far
// shadow is not aliased. Branch-free, so the derivative is taken in whatever
// control flow its caller is in.
fn cloudLit(p: vec3f) -> f32 {
  let c = cloudShadowAt(p);
  let w = max(max(fwidth(c.x), uniforms.cloudShadowRay.w), 1e-4);
  return mix(1.0, uniforms.cloudShadow.w, smoothstep(-w, w, c.x) * c.y);
}

// The same for the AIR: the same penumbra, no derivative — the march
// integrates it.
fn cloudLitAir(p: vec3f) -> f32 {
  let c = cloudShadowAt(p);
  let w = max(uniforms.cloudShadowRay.w, 1e-4);
  return mix(1.0, uniforms.cloudShadow.w, smoothstep(-w, w, c.x) * c.y);
}
`;

/**
 * The stepped shadow lookup (its uniforms are declared per side). Included by the cel,
 * grass and water fragment shaders so all three sample the SAME depth maps with
 * the SAME kernel.
 *
 * Grass and water went without this for as long as they existed, and the
 * artefact is the loudest continuity break the frame had: the key light is the
 * moon, so a cottage lays a hard shadow across the ground — and that shadow
 * stopped dead at the edge of a grass rect and at the waterline, because the
 * two surfaces standing in the same shadow were the two that could not see it.
 *
 * **THERE ARE TWO MAPS NOW AND ONE LOOKUP OVER BOTH.** The world's
 * (`ShadowSystem`) re-renders only when its window moves and carries ~150
 * static casters; the bodies' (`BodyShadows`) re-renders every frame and carries
 * soldiers and hulls as proxy boxes. `shadowTap` is spent once on each and the
 * results combined with `min` — **in LIT space, before the darkness mix**,
 * which is what makes the combination free of an ordering: either occluder is
 * enough, each map answers "lit" outside its OWN volume and ramps back to lit
 * over its own `edgeFade`, so neither boundary can darken past the other and
 * nothing has to know which map is the bigger one.
 *
 * **The world's map is itself two CASCADES, and they combine differently.**
 * A near map of the same casters at a fine texel is laid OVER the far one by
 * its own edge weight (`shadowTapW`) rather than `min`'d with it — both
 * answer for the same occluders, and a `min` would let the far map's coarse,
 * inflated texels darken what the near one resolves as lit.
 *
 * **The darkness mix moved OUT of the tap for that**, and it is exactly
 * equivalent rather than nearly: `mix(dark, 1, x)` is affine in `x` and fixes
 * `x = 1`, so `mix(1, mix(dark, 1, S), E)` — the form this shipped with — is
 * `mix(dark, 1, mix(1, S, E))` for the single-map case. The picture is
 * unchanged on a frame with nobody in it.
 *
 * A consumer owes every name it reads: a program of ours off the frame's block
 * and textures (`render/frame.ts`, which `ShadowBindings` fills; the water
 * binds only those, `render/waterProgram.ts`).
 */
export const CEL_SHADOW = `
#include<celCloud>

// Stepped directional shadows. lightMatrix is lightTransformToRef's
// view*projection (core/shadowWindow.ts: the ShadowGenerator's arithmetic,
// the generator gone since X5.3d) with no [0,1] bias baked in, so the XY
// remap below is the usual uv = clip.xy*0.5+0.5.
//
// **The DEPTH is not remapped at all, and that is a WebGPU fact rather than a
// choice.** Under WebGPU engine.isNDCHalfZRange is true, so a clip-space z is
// ALREADY in [0, 1] — and DirectionalLight.getDepthMinZ/MaxZ return 0 and 1
// there, which makes Babylon's own depthValuesSM (0, 1) and its caster metric
// (position.z + 0) / 1 the raw clip z. The receiver has to compare against
// exactly that, so depth here is sc.z and the range gate is [0, 1] — but what a
// map HOLDS is that depth from the middle of its volume (SHADOW_MIDDLE).
//
// **This carried the GLSL form through the WebGPU migration** — (clip.z + 1)
// * 0.5, which is correct under WebGL's [-1, 1] depth — and what it cost is
// worth writing down, because the failure did not look like a shadow bug. A
// receiver at the focus plane sits at z ~ 0.51 and was compared as 0.76
// against a caster depth of 0.51, so EVERY texel inside the window failed the
// test: the depth map decided nothing, the window's edge became a hard line
// between all-shadowed and all-lit (this function is fully lit outside it), and
// what a player saw was a pool of shade travelling with them. The edge ramp
// added since would have SOFTENED that line and not removed it — it is a
// property of the boundary, and the bug was that everything inside the
// boundary was shadow. No bias papers
// over it — the error is (1 - z) / 2, half the depth range at the near plane,
// and it reaches zero only at the far one.

// Hard two-level shadow: lit or not, nothing in between — a soft penumbra
// would fight the flat bands. The sample point is pushed off the facet along
// its normal so a flat face never tests against its own depth (acne).
//
// **The volume's own BOUNDARY is the one place that is not two-level, and it
// is not a penumbra.** Outside the ortho volume there is no depth to compare
// against, so the honest answer is fully lit — and answering it abruptly puts
// a straight line across open ground that slides along with the player, which
// is a harder artefact than any softness. The last edgeFade of the volume
// therefore ramps the whole shadow term back to 1.0. What is being faded is
// the ABSENCE of information rather than the edge of a shadow: an occluder
// still casts a hard-edged shape out there, it is just drawn weaker the
// nearer it is to falling off the map, so what the eye reads is the same
// distance haze that is about to take the geometry too. The two-level rule
// still holds everywhere a shadow is actually resolved.
//
// The normal passed in is the one to OFFSET along, which is not always the one
// being lit: it must be the real geometry's. The cel shader hands it the facet
// normal rather than the bumped one, and water hands it the flat up-vector
// rather than the wave normal, for the same reason in both cases — the relief
// is a fiction, and offsetting along a fiction moves the shadow with it.
//
// **The edge is a CONTOUR of a smooth field, and that is the whole design.**
// A plain depth compare is a step function over the map's texel grid, so a
// single tap draws that grid on screen — at 110 m over 2048 texels an edge
// climbs in 5.4 cm steps, and on a wall the low sun rakes across, one texel
// is stretched over many pixels and the staircase is the shadow's outline.
// What this takes instead is the compare FILTERED: the 4x4 texels round the
// receiver, each compared, weighted by a cubic B-spline (shadowCubic — four
// textureGathers, so sixteen texels for four fetches). That field is smooth,
// its 0.5 contour runs through the staircase rather than around it, and the
// contour is then CUT back to a hard line by a smoothstep about one pixel
// wide (fwidth of the field, times edgePixels). So the shadow keeps the flat
// bands' hard two-level edge — the penumbra is a pixel at every distance,
// never a texel — and what it loses is the grid.
//
// **It used to be four point taps ROTATED by a hash of the pixel**, which
// turned the staircase into noise rather than removing it: four taps give a
// five-step ladder, and a per-pixel random rotation picks a different rung on
// each neighbouring pixel, so where one texel covered ten pixels its edge was
// a ten-pixel band of salt and pepper — the dotted outline under every sill
// and down every buttress. A filter that is a function of POSITION alone is
// the same on neighbouring pixels, so this has no noise to dissolve.
//
// **Cubic, because bilinear was tried and left a sawtooth.** Four bilinear taps
// a quarter texel apart took the noise out and left the contour scalloped a
// fraction of a texel deep along every diagonal — invisible face-on, and drawn
// out into regular teeth on a wall the low sun rakes. The cubic weights the
// same sixteen texels so that the field is smooth to its second derivative,
// and the scallops go with it. What it costs is the smallest shadow: a lone
// texel peaks at 0.44 and is cut away. A line one texel wide survives (0.67),
// which is every rail and leaflet, and at the near cascade's 2.3 cm a lone
// texel is nothing the kit builds. Widening the footprint further would not
// soften the edge — the cut takes softness back — it would round corners.
//
// **No filter fixes a texel that is too big**, which is why the world has a
// NEAR cascade (shadowVisibility): a raked wall stretches a 10 cm texel over a
// dozen pixels, and the best contour through it still wanders a fraction of
// that texel either side of the true line. Only density takes that out.
//
// **And each of the sixteen is compared at the depth the RECEIVER has there**, not
// at the one it has at the pixel (shadowLean). A wall the light rakes is a hand
// nearer the light at one of them than at the next, so one depth for all of them
// cuts the shadow along the grid, in teeth, wherever it meets what casts it; and
// the offset and the bias had to be big enough to hide the same error in a face's
// comparison with itself, which left a lit gap between a beam and its shadow.
//
// The gather is taken at the CORNER shared by its four texels, and the weights
// are worked out from the same floor: a gather taken at the tap itself lets the
// hardware's own sub-texel rounding pick the next footprint over on the last
// few hundredths of a texel, which is a one-texel seam along every texel row.
//
// **No early return before the fwidth**: the derivative must be taken by every
// pixel of the quad, and the volume's edge ramp already answers lit outside it
// (smoothstep of a negative edge is 0), so a receiver out there just samples a
// clamped texel nobody reads.
//
// The texture and the sampler are textureGather'd and never textureSample'd:
// the map carries no mip chain, and an implicit LOD reached through control
// flow WGSL cannot prove uniform is the error that settled that rule.

// One bilinear-filtered compare: the 2x2 round uv. The lamps' cheapest rung.
fn shadowCmp(tex: texture_2d<f32>, smp: sampler, uv: vec2f, size: vec2f, depth: f32) -> f32 {
  let t = uv * size - 0.5;
  let i = floor(t);
  let f = t - i;
  // Order is (u0,v1) (u1,v1) (u1,v0) (u0,v0).
  let lit = step(vec4f(depth), textureGather(0, tex, smp, (i + 1.0) / size));
  return mix(mix(lit.w, lit.z, f.x), mix(lit.x, lit.y, f.x), f.y);
}

// The compare over the 4x4 texels round uv, weighted by a CUBIC B-spline —
// four gathers, each at the corner its own 2x2 shares, with i the texel the
// second of four sits in along each axis. lean is what the receiver's own depth
// gains a texel along u and along v.
fn shadowCubic(tex: texture_2d<f32>, smp: sampler, uv: vec2f, size: vec2f, depth: f32, lean: vec2f) -> f32 {
  let t = uv * size - 0.5;
  let i = floor(t);
  let f = t - i;
  let f2 = f * f;
  let f3 = f2 * f;
  let w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  let w3 = f3 / 6.0;
  let wx = vec4f(w0.x, w1.x, w2.x, w3.x);
  // The receiver's depth at each of the four columns and what each row adds to it.
  let du = depth + lean.x * (vec4f(-1.0, 0.0, 1.0, 2.0) - f.x);
  let dv = lean.y * (vec4f(-1.0, 0.0, 1.0, 2.0) - f.y);
  // Gather order is (u0,v1) (u1,v1) (u1,v0) (u0,v0).
  let a = step(du.xyyx + dv.yyxx, textureGather(0, tex, smp, (i + vec2f(0.0, 0.0)) / size));
  let b = step(du.zwwz + dv.yyxx, textureGather(0, tex, smp, (i + vec2f(2.0, 0.0)) / size));
  let c = step(du.xyyx + dv.wwzz, textureGather(0, tex, smp, (i + vec2f(0.0, 2.0)) / size));
  let e = step(du.zwwz + dv.wwzz, textureGather(0, tex, smp, (i + vec2f(2.0, 2.0)) / size));
  return w0.y * dot(vec4f(a.w, a.z, b.w, b.z), wx)
    + w1.y * dot(vec4f(a.x, a.y, b.x, b.y), wx)
    + w2.y * dot(vec4f(c.w, c.z, e.w, e.z), wx)
    + w3.y * dot(vec4f(c.x, c.y, e.x, e.y), wx);
}

// How a plane facing n leans away from the light: metres of depth it gains a metre
// along the map's u and along its v. m's rows are the light's three axes in the
// world, square to one another, so of every map of ONE light the answer is the same.
// Held under SHADOW_LEAN: a face edge on to the light has no lean to speak of and
// no key. Of a map that is off no axis has a length, and the lean is none.
fn shadowLean(n: vec3f, m: mat4x4f) -> vec2f {
  let x = vec3f(m[0][0], m[1][0], m[2][0]);
  let y = vec3f(m[0][1], m[1][1], m[2][1]);
  let z = vec3f(m[0][2], m[1][2], m[2][2]);
  let on = vec3f(dot(n, x), dot(n, y), dot(n, z))
    * inverseSqrt(max(vec3f(dot(x, x), dot(y, y), dot(z, z)), vec3f(1e-12)));
  if (abs(on.z) < 1e-4) {
    return vec2f(0.0);
  }
  let lean = on.xy / -on.z;
  return lean * min(1.0, ${SHADOW_LEAN.toFixed(1)} / max(length(lean), 1e-6));
}

// One map's answer, as a pair: x is how LIT this receiver is by it, 0..1, and
// y how far INSIDE its volume, as the 0..1 weight of the edge ramp — kept
// apart so the cascades can blend by it (shadowTap below applies it for every
// other map). The darkness mix is deliberately NOT applied — see the header
// for why that has to come after the maps are combined.
//
// **The texture and the sampler are function PARAMETERS**, which is legal WGSL
// for a handle passed straight from a module-scope declaration and is the only
// way two maps can share one kernel. Babylon's WGSL processor rewrites the
// module-scope texture and sampler DECLARATIONS into group/binding pairs and
// leaves every reference alone, so a parameter list it never matched is a
// parameter list it never touched. The alternative was a second copy of the
// tap, which is the exact failure mode this file's header exists to describe.
//
// lean is the receiver's own (shadowLean); none is one depth for all sixteen.
//
// Babylon's rewrite of those declarations was a regex over the whole shader
// source, comments included, which is why wgsl/includes.ts stripped every
// entry's comments before registering it (until BABYLON_EXIT.md X6.1c).
fn shadowTapW(
  lean: vec2f,
  m: mat4x4f,
  tex: texture_2d<f32>,
  smp: sampler,
  p: vec3f,
  bias: f32
) -> vec2f {
  let sc4 = m * vec4f(p, 1.0);
  let sc = sc4.xyz / sc4.w;
  let uv = sc.xy * 0.5 + 0.5;
  // How far inside the volume this receiver is, along whichever of the three
  // axes it is closest to leaving by: 0 at a face, 0.5 at the focus. One
  // min chain rather than three gates, because the ramp below has to be the
  // same ramp on all three or the softened faces meet the hard ones at a
  // corner and the corner is the line again.
  let edge = min(
    min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)),
    min(sc.z, 1.0 - sc.z)
  );
  let depth = sc.z - bias - ${SHADOW_MIDDLE.toFixed(1)};
  let size = vec2f(textureDimensions(tex, 0));
  // Metres a texel, and the map's own depth a metre.
  let texel = 2.0 / size.x * length(vec3f(m[0][2], m[1][2], m[2][2]))
    / max(length(vec3f(m[0][0], m[1][0], m[2][0])), 1e-6);
  let field = shadowCubic(tex, smp, uv, size, depth, lean * texel);
  // Cut at 0.5, one pixel wide. Where a texel is smaller than a pixel the
  // field moves faster than the clamp and this is the field itself, which is
  // sub-pixel there anyway; the floor keeps a texel that fills the screen from
  // drawing an edge sharper than the raster can.
  let w = clamp(fwidth(field) * ${SHADOW_EDGE_PX.toFixed(3)}, 0.02, 0.5);
  let shade = smoothstep(0.5 - w, 0.5 + w, field);
  // The outermost band of the volume as a weight. Cubic and not linear: a
  // linear ramp is flat-shaded ground with a crease in it at each end, and a
  // crease across open sand is the artefact this exists to remove rather
  // than a milder version of it.
  return vec2f(shade, smoothstep(0.0, ${EDGE_FADE.toFixed(4)}, edge));
}

// One map's answer with its edge ramped back to fully LIT — what every map
// but a cascade's near half wants.
fn shadowTap(
  lean: vec2f,
  m: mat4x4f,
  tex: texture_2d<f32>,
  smp: sampler,
  p: vec3f,
  bias: f32
) -> f32 {
  let t = shadowTapW(lean, m, tex, smp, p, bias);
  return mix(1.0, t.x, t.y);
}

fn shadowVisibility(n: vec3f, posW: vec3f) -> f32 {
  // Offset once, along the receiver's own facet, and spent on both maps. It is
  // a property of the surface being lit and not of what is shading it.
  //
  // **Always TOWARD the light**, which is the facet normal on a lit face and
  // its reverse on a face turned away. Both maps record BACK faces, so a face
  // turned away from the light is its own caster's recorded surface: offset
  // along its normal it steps BEHIND itself and shades itself, which takes the
  // translucency off every awning's underside (the one term such a face is
  // lit by). Offset toward the light it tests lit against itself and shadowed
  // against anything else in front of it, which is the right answer on both
  // counts. The light's travel direction is the depth axis of its own matrix
  // (row 2), so this needs no uniform the three consumers do not already have.
  let lightTravel = vec3f(
    uniforms.lightMatrix[0][2], uniforms.lightMatrix[1][2], uniforms.lightMatrix[2][2]);
  let toward = select(1.0, -1.0, dot(n, lightTravel) > 0.0);
  let p = posW + n * (toward * uniforms.shadowParams.z);
  // The world is TWO cascades of one caster set: the far map ramps to lit at
  // its own edge as every map does, and the near one is laid over it by ITS
  // edge weight — so crossing the near window's boundary is the far map's
  // coarser texel taking over, never a shadow ending.
  let lean = shadowLean(n, uniforms.lightMatrix);
  let far = shadowTap(lean, uniforms.lightMatrix, shadowMap, shadowMapSampler, p,
    uniforms.shadowParams.x);
  // Offset by its OWN amount: the offset is sized to a texel, and the far
  // map's would carry the sample past every thin caster this one resolves.
  let pNear = posW + n * (toward * uniforms.nearShadowParams.y);
  let near = shadowTapW(lean, uniforms.nearLightMatrix, nearShadowMap, nearShadowMapSampler, pNear,
    uniforms.nearShadowParams.x);
  let world = mix(far, near.x, near.y);
  let bodies = shadowTap(lean, uniforms.bodyLightMatrix, bodyShadowMap, bodyShadowMapSampler,
    p, uniforms.bodyShadowParams.x);
  // Either occluder is enough, and min is the only combination that does not
  // invent a darkness neither map claimed: multiplying two 0.15 terms is 0.0225,
  // which is a black hole where a soldier stands in a doorway's shadow.
  return mix(uniforms.shadowParams.y, 1.0, min(world, bodies));
}

// ---- THE LAMPS' SHADOWS (systems/LocalShadows.ts) ----
//
// Every shadowed point and spot light is drawn into ONE atlas of square tiles
// — six per point light (a cube, face by face), one per spot — which is how
// this reaches every shadowed lamp through a single texture binding. A tile
// holds the RADIAL distance to the nearest caster over the light's range, and
// the atlas records BACK faces, for the moon map's reason.
//
// Per slot, beside the pointPos/pointRange every consumer already declares:
//   pointSpot.xyz  the spot's axis, unit; w its outer cosine, or -2 for a
//                  point light that shines every way
//   pointShade.x   the spot's inner cosine
//   pointShade.y   the first tile of the STATIC layer, or -1
//   pointShade.z   the first tile of the DYNAMIC layer, or -1
// Both layers at -1 is a light the atlas is not shadowing this frame, and the
// caller falls back to whatever it had (the cel shader's volume visibility).

// The up vector a face's frame is built from — the same rule
// LocalShadows.faceFrame spends on the CPU side, which is the one thing the
// two halves of this cannot disagree about: straight up, unless the face looks
// straight up or down, where it is +Z.
fn localUp(f: vec3f) -> vec3f {
  return select(vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(f.y) > 0.99);
}

// How lit a receiver at d (world offset from the light) is by one LAYER of
// one light, 0..1. rel is the receiver's radial distance over the light's
// range, bias already taken off.
fn localLayer(base: f32, d: vec3f, rel: f32, spot: vec4f) -> f32 {
  var f: vec3f;
  var face = 0.0;
  var tanHalf = 1.0;
  if (spot.w > -1.5) {
    // A spot is one face down its own axis, as wide as its outer cone.
    f = spot.xyz;
    let c = clamp(spot.w, 0.2, 0.9999);
    tanHalf = sqrt(1.0 - c * c) / c;
  } else {
    // The cube face the receiver is on, in LocalShadows' order: +X -X +Y -Y +Z -Z.
    let a = abs(d);
    if (a.x >= a.y && a.x >= a.z) {
      f = vec3f(sign(d.x), 0.0, 0.0);
      face = select(1.0, 0.0, d.x > 0.0);
    } else if (a.y >= a.z) {
      f = vec3f(0.0, sign(d.y), 0.0);
      face = select(3.0, 2.0, d.y > 0.0);
    } else {
      f = vec3f(0.0, 0.0, sign(d.z));
      face = select(5.0, 4.0, d.z > 0.0);
    }
  }
  let r = normalize(cross(localUp(f), f));
  let u = cross(f, r);
  let w = dot(d, f);
  if (w <= 1e-4) { return 1.0; }
  let st = vec2f(dot(d, r), dot(d, u)) / (w * tanHalf);
  // Outside a spot's square is outside its cone as well; the cone term has
  // already taken the light away there, so lit is the honest answer.
  if (abs(st.x) > 1.0 || abs(st.y) > 1.0) { return 1.0; }

  let tile = base + face;
  let row = floor(tile / uniforms.localAtlas.x);
  let col = tile - row * uniforms.localAtlas.x;
  let side = uniforms.localAtlas.y;
  let texel = uniforms.localAtlas.z;
  let origin = vec2f(col, row) * side;
  // Clamped inside the tile by the filter's whole reach — the cubic's 4x4
  // runs two texels either side of the receiver — so no texel of a
  // neighbour's face is ever weighed.
  let uv = clamp(origin + (st * 0.5 + 0.5) * side,
    origin + vec2f(texel * 2.0), origin + vec2f(side - texel * 2.0));
  // The moon's filtered compare, for its reason: a field that is a function
  // of position, whose contour runs through the texel staircase. One rung is
  // one bilinear gather; four is the moon's cubic over four.
  let size = vec2f(1.0 / texel);
  var field: f32;
  if (uniforms.localAtlas.w >= 2.0) {
    field = shadowCubic(localAtlasMap, localAtlasMapSampler, uv, size, rel, vec2f(0.0));
  } else {
    field = shadowCmp(localAtlasMap, localAtlasMapSampler, uv, size, rel);
  }
  // A FIXED cut and not the moon's fwidth one: this runs inside the light loop
  // behind per-pixel early returns, where a derivative is not defined.
  return smoothstep(0.3, 0.7, field);
}

// ---- THE LIGHTNING'S KEY (ShadowSystem.flash, LightningStrikes) ----
//
// A second directional light over a depth map of its own, rendered ONCE when a
// strike starts and aimed along it — so the moon's maps never move. flashColor
// is already times the flash's envelope and is black between strikes, which is
// what the early-out below keys on. The map records back faces and is read
// with the moon's kernel; a strike's shadow is fully dark, because the flash
// is the light being taken away and nothing else is being dimmed.

// How lit a receiver is by the flash, 0..1. The offset rule is
// shadowVisibility's: along the TRUE facet, always toward the light.
fn flashVisibility(n: vec3f, posW: vec3f) -> f32 {
  let toward = select(1.0, -1.0, dot(n, uniforms.flashDir) > 0.0);
  let p = posW + n * (toward * uniforms.shadowParams.z);
  return shadowTap(shadowLean(n, uniforms.flashLightMatrix), uniforms.flashLightMatrix, flashMap, flashMapSampler, p,
    uniforms.flashParams.x);
}

// The flash's whole contribution: banded like the key, cut by its own map.
// n is the normal being LIT, facet the true one the shadow offsets along.
fn flashLight(n: vec3f, facet: vec3f, posW: vec3f) -> vec3f {
  if (max(uniforms.flashColor.r, max(uniforms.flashColor.g, uniforms.flashColor.b)) <= 0.0) {
    return vec3f(0.0);
  }
  // A facet turned from it has none, whichever way the relief on it looks: see celSurface's key.
  let ndl = clamp(dot(n, -uniforms.flashDir), 0.0, 1.0) * step(0.0, dot(facet, -uniforms.flashDir));
  return uniforms.flashColor * band(ndl, 4.0) * flashVisibility(facet, posW);
}

// One slot's cone (x, 0..1) and its shadow (y, 0..1 — or -1 where the atlas
// has no answer for this light and the caller keeps its own).
//
// The normal is the one to OFFSET along, the true facet's, for
// shadowVisibility's reason, and the offset is always TOWARD the light, for
// the same one.
fn pointLocal(i: i32, posW: vec3f, n: vec3f) -> vec2f {
  let spot = uniforms.pointSpot[i];
  let shade = uniforms.pointShade[i];
  let toP = posW - uniforms.pointPos[i];
  var cone = 1.0;
  if (spot.w > -1.5) {
    let c = dot(toP / max(length(toP), 1e-4), spot.xyz);
    cone = smoothstep(spot.w, max(shade.x, spot.w + 1e-4), c);
  }
  if (shade.y < 0.0 && shade.z < 0.0) { return vec2f(cone, -1.0); }
  // A facet that faces AWAY from the light is in its own solid's shadow, and a
  // back-face tile cannot say so: that facet IS one of the back faces the tile
  // recorded, so it reads as lit unless something stands nearer the light —
  // which put a quarter of a forge on the OUTSIDE of the smithy's front wall,
  // with the roof truss behind it printed across the stone as shadow. Every
  // caster is closed, so the honest answer is always "occluded".
  if (dot(n, toP) > 0.0) { return vec2f(cone, 0.0); }
  let toward = select(-1.0, 1.0, dot(n, toP) < 0.0);
  let d = toP + n * (toward * uniforms.localParams.y);
  let rel = (length(d) - uniforms.localParams.x) / max(uniforms.pointRange[i], 1e-3);
  var lit = 1.0;
  if (shade.y >= 0.0) { lit = min(lit, localLayer(shade.y, d, rel, spot)); }
  if (shade.z >= 0.0) { lit = min(lit, localLayer(shade.z, d, rel, spot)); }
  return vec2f(cone, lit);
}
`;

/**
 * `CONFIG.gi.edgeFade`, as a literal for `celGi` — the same reasoning as
 * `EDGE_FADE` above: it never varies, so it costs no binding.
 */
const GI_EDGE_FADE = Math.min(Math.max(CONFIG.gi.edgeFade, 1e-3), 0.95);

/**
 * THE IRRADIANCE VOLUME, as the cel fragment reads it — `systems/GiVolume.ts`
 * owns the textures, the trace and every uniform named here.
 *
 * **Seven textures and five uniforms, and a consumer owes all of them**:
 * the frame's (`render/frame.ts`), filled by `CelMaterialFactory` off what
 * `GiVolume` published. `GiVolume` is constructed before the first frame,
 * and stands a real texture up on
 * every one of the seven even when the setting is off, for the reason
 * `BodyShadows` does: a declared sampler with nothing behind it is a bind group
 * that fails to build and every draw using it lost.
 *
 * **The volume is a WINDOW that scrolls with the eye, addressed TOROIDALLY**:
 * a probe column at world index `c` lives in texel `c mod columns`, and the
 * sampler REPEATS on the two horizontal axes, so the hardware's own trilinear
 * filter is correct across the seam with no remapping here at all. The only
 * thing that is not is the pair of columns either side of the window's own
 * edge — the newest and the oldest — which is why the outermost `edgeFade` of
 * the window ramps back to the flat ambient before it can be read.
 *
 * **Its layers follow the GROUND**: layer `k` of a column stands `(k + 0.5) *
 * layerHeight` above that column's floor, and the floor is carried in the
 * irradiance texture's alpha (relative to `giWindow.w`, which keeps it inside
 * half-float precision on a volcano). So the height lookup is one fetch before
 * the two that read the light.
 *
 * **What is stored is PREMULTIPLIED by each probe's validity** (`giDir.w`: 1
 * for a probe that traced from open air, 0 for one buried in a wall, or one not
 * yet traced for the column it now stands for). Dividing by the filtered weight
 * averages only the valid probes among the eight, which is what keeps a
 * buried probe from printing a dark halo on the face of the wall it is buried
 * in — without a second fetch or a validity mask.
 *
 * **The lookup returns IRRADIANCE, and the caller bands it**: what the frame
 * holds is the cel shader's own units (a colour times a light), so the traced
 * term can replace the flat ambient and the sky fill in place.
 */
export const CEL_GI = `
// Where a point reads the volume, and how much it may trust what it reads
// there: xyz is the texture coordinate, w the window's own edge fade times the
// fade off the top of the stack. w = 0 means "outside, use the flat path".
fn giCoord(p: vec3f) -> vec4f {
  if (uniforms.giShade.w < 0.5) {
    return vec4f(0.0);
  }
  let spacing = 1.0 / uniforms.giGrid.x;
  let d = abs(p.xz - vec2f(uniforms.giWindow.x, uniforms.giWindow.z));
  let far = max(d.x, d.y);
  let half = uniforms.giWindow.y;
  var w = 1.0 - smoothstep(half * (1.0 - ${GI_EDGE_FADE.toFixed(4)}), half - spacing, far);
  if (w <= 0.0) {
    return vec4f(0.0);
  }
  let cols = uniforms.giGrid.y;
  let layers = uniforms.giGrid.z;
  let u = (p.x * uniforms.giGrid.x + 0.5) / cols;
  let r = (p.z * uniforms.giGrid.x + 0.5) / cols;
  let floorY = textureSampleLevel(giIrr, giIrrSampler, vec3f(u, 0.5 / layers, r), 0.0).a
    + uniforms.giWindow.w;
  let v = (p.y - floorY) * uniforms.giGrid.w;
  // Off the top of the stack the column says nothing, so the flat path takes
  // over across one layer — and under the floor, which only a probe offset
  // along a normal pointing down can reach, the bottom layer answers.
  w *= 1.0 - smoothstep(1.0, 1.0 + 1.0 / layers, v);
  return vec4f(u, clamp(v, 0.0, 1.0), r, w);
}

// The traced irradiance arriving at a surface facing n, and how much of it to
// use. Evaluated from order-1 spherical harmonics: the colour is carried in the
// constant band, the DIRECTION in the linear band of luminance alone, which is
// all a banded surface can show and half the storage of three linear bands.
fn giIrradiance(c: vec4f, n: vec3f) -> vec4f {
  if (c.w <= 0.0) {
    return vec4f(0.0);
  }
  let t0 = textureSampleLevel(giIrr, giIrrSampler, c.xyz, 0.0);
  let t1 = textureSampleLevel(giDir, giDirSampler, c.xyz, 0.0);
  let valid = t1.w;
  if (valid < 0.02) {
    return vec4f(0.0);
  }
  let c0 = t0.rgb / valid;
  let c1 = t1.xyz / valid;
  // The cosine lobe's own convolution of the two bands: pi * Y0 and
  // 2pi/3 * Y1, folded into one constant each.
  let e0 = c0 * 0.886227;
  let lum0 = dot(e0, vec3f(0.2126, 0.7152, 0.0722));
  let lumN = lum0 + 1.023327 * dot(c1, n);
  let ratio = select(0.0, clamp(lumN / lum0, 0.0, 2.5), lum0 > 1e-5);
  return vec4f(e0 * ratio, c.w * clamp(valid * 3.0, 0.0, 1.0));
}

// The sixteen visibility channels from here, one per light holding a slot —
// giSlotChannel says which is whose — and 1 wherever the volume has nothing to
// say, which is the old rule (a light reaches everything in its range). Four
// fetches ONCE per pixel, before the light loop, rather than one per light
// inside it.
fn giPointVis(c: vec4f) -> array<vec4f, 4> {
  var v = array<vec4f, 4>(vec4f(1.0), vec4f(1.0), vec4f(1.0), vec4f(1.0));
  if (c.w <= 0.0 || uniforms.giBand.w < 0.5 || uniforms.giExtra.z > 0.5) {
    return v;
  }
  let one = vec4f(1.0);
  v[0] = mix(one, textureSampleLevel(giVis0, giVis0Sampler, c.xyz, 0.0), c.w);
  v[1] = mix(one, textureSampleLevel(giVis1, giVis1Sampler, c.xyz, 0.0), c.w);
  v[2] = mix(one, textureSampleLevel(giVis2, giVis2Sampler, c.xyz, 0.0), c.w);
  v[3] = mix(one, textureSampleLevel(giVis3, giVis3Sampler, c.xyz, 0.0), c.w);
  return v;
}

// THE SUN PAST THE SHADOW MAP. The world's depth map covers one window and
// answers fully lit outside it (celShadow), which on a big map is a line
// across open ground past which no building casts anything. Every probe also
// traced whether IT can see the sun, so where the map has run out and the
// volume has not, the shadow is the volume's: coarse — one answer per probe —
// but cut hard with a narrow step, so what reads at that range is a shadow's
// shape and not a lattice. Blended over the map's own edge ramp, so the two
// never meet at a line.
fn giFarShadow(p: vec3f, c: vec4f, mapShadow: f32) -> f32 {
  if (c.w <= 0.0) {
    return mapShadow;
  }
  let sc4 = uniforms.lightMatrix * vec4f(p, 1.0);
  let sc = sc4.xyz / sc4.w;
  let uv = sc.xy * 0.5 + 0.5;
  let edge = min(
    min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)),
    min(sc.z, 1.0 - sc.z));
  let known = smoothstep(0.0, ${EDGE_FADE.toFixed(4)}, edge);
  if (known >= 1.0) {
    return mapShadow;
  }
  let sun = textureSampleLevel(giAux, giAuxSampler, c.xyz, 0.0).r;
  let far = mix(uniforms.shadowParams.y, 1.0, smoothstep(0.4, 0.6, sun));
  return mix(mix(1.0, far, c.w), mapShadow, known);
}

// How much of the SKY a point sees, off the probes' own sky test (aux green)
// — what a lightning flash's fill reaches. 1 where the volume has no answer,
// so with bounce light off a flash lights everything it would have without
// walls, which is the old flat sky fill's rule too.
fn giSkySeen(c: vec4f) -> f32 {
  if (c.w <= 0.0) {
    return 1.0;
  }
  return mix(1.0, textureSampleLevel(giAux, giAuxSampler, c.xyz, 0.0).g, c.w);
}

// Bounce light OFF: how much of the flat ambient and sky fill reaches a point,
// 1 in the open and CONFIG.gi.rooms.shade in a closed room, off the share of the sky its
// probes see. aux blue is the probes' validity, dividing out the buried ones
// as giIrradiance does; a probe with no answer yet says open.
fn giRoomShare(c: vec4f) -> f32 {
  if (c.w <= 0.0) {
    return 1.0;
  }
  let a = textureSampleLevel(giAux, giAuxSampler, c.xyz, 0.0);
  let sky = select(1.0, clamp(a.g / max(a.b, 1e-3), 0.0, 1.0), a.b > 0.02);
  let open = smoothstep(${CONFIG.gi.rooms.skyFrom.toFixed(4)}, ${CONFIG.gi.rooms.skyTo.toFixed(4)}, sky);
  return mix(1.0, mix(${CONFIG.gi.rooms.shade.toFixed(4)}, 1.0, open), c.w);
}

// One lamp's channel at one point: giPointVis for a pixel that reads only the
// lamps in reach of it.
fn giLampVis(c: vec4f, ch: i32) -> f32 {
  if (c.w <= 0.0 || uniforms.giBand.w < 0.5) {
    return 1.0;
  }
  var v = vec4f(1.0);
  switch (ch / 4) {
    case 0: { v = textureSampleLevel(giVis0, giVis0Sampler, c.xyz, 0.0); }
    case 1: { v = textureSampleLevel(giVis1, giVis1Sampler, c.xyz, 0.0); }
    case 2: { v = textureSampleLevel(giVis2, giVis2Sampler, c.xyz, 0.0); }
    default: { v = textureSampleLevel(giVis3, giVis3Sampler, c.xyz, 0.0); }
  }
  return mix(1.0, v[ch % 4], c.w);
}

// A band whose ceiling is not 1: the indirect term is cut into steps of the
// reference luminance and may climb past it (a sunlit wall's bounce), up to
// giExtra.x references. The edge is the shared band's fwidth-footed one.
fn giBandOpen(x: f32, steps: f32) -> f32 {
  let y = x * steps;
  let w = clamp(fwidth(y), 0.15, 0.5);
  return min((floor(y) + smoothstep(0.5 - w, 0.5 + w, fract(y))) / steps, uniforms.giExtra.x);
}
`;

/**
 * The reflection probe a mirror samples, and the parallax correction that
 * stops it reading as a decal.
 *
 * **Shared verbatim by the two surfaces in the game that hold up a mirror** —
 * the glazing (`CEL_GLASS`) and the water — because both sample cubes
 * `ReflectionSystem` bakes the same way, and both subtleties in the function
 * are exactly the kind that get fixed in one copy and left standing in the
 * other. A program that includes this owes `reflectProbe` and `reflectionCube`
 * in its own declarations (the glazing's are the cel material's,
 * `render/celMaterial.ts`; the water's its own).
 */
export const CEL_PROBE = `
// The Y flip, which every sampler of one of these cubes owes.
//
// A cube face is stored top-down while a framebuffer is bottom-up, so a cube
// RENDERED into comes out mirrored about the horizon. Babylon says as much by
// giving a cube render target INVCUBIC_MODE, and its own reflection path
// spends that define on this one line. Without it a mirror returns the
// pavement where the sky should be, which reads as glass that is simply too
// dark rather than as anything upside down — the mistake is invisible until
// it is looked for.
fn probeCubeDir(dir: vec3f) -> vec3f {
  return vec3f(dir.x, -dir.y, dir.z);
}
`;

/**
 * The parallax half of a probe: the box a mirrored ray leaves the world
 * through, and the re-aim that turns an infinite-distance cube into one with
 * a place in it.
 *
 * **Separate from `celProbe` because the two mirrors want opposite things.** A
 * pane is vertical and a player walks ALONG it, so a decal that sits still as
 * you pass is exactly what the correction exists to stop. Water is horizontal
 * and its probe stands ON it, so what its rays can reach is the far surround —
 * far enough that an infinite cube is nearly right, and correcting it against
 * a map-sized box collapses every pixel onto the same far exit point. So the
 * glazing includes this and the water does not, and neither carries the
 * other's uniforms.
 */
export const CEL_PROBE_BOX = `
// Parallax correction for the reflection cube: where the mirrored ray leaves
// the map, expressed as a direction from the point the cube was baked at.
//
// A cube map is a picture taken from ONE place, and sampled with the raw
// mirrored ray it behaves as if everything in it were infinitely far away —
// so the city in a pane would sit still while the player walks past it, which
// reads as a decal rather than as a reflection. Intersecting the ray with a
// box that stands in for the world and re-aiming from the bake point at the
// hit is the standard correction, and here the box is not an approximation of
// anything: it is the map's own extent, which is a square with a hard boundary
// on all four sides and a roofline over it.
//
// The reciprocal is taken against a floor rather than the component itself. A
// ray exactly parallel to a face divides by zero, which is a well-behaved
// infinity that never wins the min below — but a ray parallel to a face it is
// also exactly ON divides zero by zero, and one NaN takes the whole sample
// with it. sign() cannot supply the missing direction (sign(0) is 0), so the
// magnitude is clamped and the sign restored by hand.

fn reflectBoxDir(dir: vec3f, pos: vec3f) -> vec3f {
  var sgn = sign(dir);
  sgn += 1.0 - abs(sgn);
  let inv = 1.0 / (sgn * max(abs(dir), vec3f(1e-5)));
  let tHi = (uniforms.reflectBoxMax - pos) * inv;
  let tLo = (uniforms.reflectBoxMin - pos) * inv;
  // The far intersection on each axis; the nearest of the three is the face
  // the ray actually leaves through. max() picks the far one per axis because
  // one of the pair is behind the ray whenever pos is inside the box.
  let t = max(tHi, tLo);
  let hit = min(min(t.x, t.y), t.z);
  let aimed = (pos + dir * max(hit, 0.0)) - uniforms.reflectProbe.xyz;
  return probeCubeDir(aimed);
}
`;

/**
 * Triangular-PDF dither at one LSB, keyed on the pixel and NOT on time.
 *
 * **The source and the argument are both in `Dither.ts`**, and this is the one
 * entry in the table that reaches for its text instead of stating it. Why it
 * exists at all, why it is not in the grade, why one LSB rather than half and
 * the run-length measurement that settled it are sixty lines against a
 * six-line function, and a reader arriving at either wants the other. The
 * entries above are the opposite shape — a paragraph over a paragraph — so
 * they state their own.
 */
const CEL_DITHER = DITHER_WGSL;

/**
 * Every shared chunk, by the name a body or a program `#include`s it under.
 *
 * The `cel` prefix was `wgsl/includes.ts`'s collision guard against Babylon's
 * own include store, while the names were that store's keys as well as ours
 * (until `BABYLON_EXIT.md` X6.1c); it is kept, since every program names a
 * chunk by it.
 */
export const WGSL_CHUNKS = {
  celBand: CEL_BAND,
  celCloud: CEL_CLOUD,
  celShadow: CEL_SHADOW,
  celGi: CEL_GI,
  celProbe: CEL_PROBE,
  celProbeBox: CEL_PROBE_BOX,
  celDither: CEL_DITHER,
  celHaze: CEL_HAZE,
  celSurface: CEL_SURFACE,
  celWall: CEL_WALL,
  celVertex: CEL_VERTEX,
} as const satisfies Record<`cel${string}`, string>;

/** A chunk's name. */
export type ChunkName = keyof typeof WGSL_CHUNKS;
