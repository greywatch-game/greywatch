/**
 * wgsl/celWall.ts — What stands proud on a wall and what has gone from it: brick laid
 * in courses, and a mud coat broken away from the brick under it.
 * Owns: `CEL_WALL` (the chunk `celWall` in `WGSL_CHUNKS`), one function,
 * `wallRelief(n, kind)`, which hands back the normal the light is to see, what the
 * surface's colour is multiplied by, how much of the key reaches it and how much of the
 * painted marks lie on it.
 * Invariants: it is a function of where a pixel lies on its wall (`vPaint`, metres) and
 * of the wall's breadth (`vWall`, 0 on what is no wall: `world/paintLayout.ts` writes
 * both), so it stands still and is the same on every load. It declares nothing
 * (`wgsl/chunks.ts`' rule) and reads the names the world's variant declares. **Whatever is
 * smaller than a pixel goes to its own MEAN and never to nothing**, so a wall keeps
 * its value from the doorstep to the end of the street and nothing in it crawls.
 * The geometry's facet still owns every shadow lookup: this is a fiction laid over it.
 * Never: samples a texture (the ground's variant is at the sixteen a stage may bind, and
 * the world's one short of it); moves a silhouette; is asked about a level face.
 * Contract: `docs/rendering.md`, "The walls' relief".
 */
import { CONFIG } from "../../config";
import { SURFACE_KINDS } from "../../world/surfaceKinds";

const R = CONFIG.graphics.wallRelief;
const f = (v: number): string => v.toFixed(5);
const v2 = (v: readonly [number, number]): string => `vec2f(${f(v[0])}, ${f(v[1])})`;
const v3 = (v: readonly [number, number, number]): string => `vec3f(${v.map(f).join(", ")})`;

export const CEL_WALL = `
struct WallRelief {
  n: vec3f,
  // What the surface's colour is multiplied by.
  tone: vec3f,
  // How much of the key gets to it: 0 in the shade of a coat's broken edge.
  lit: f32,
  // How much of the painted marks lie on it: none where the coat they were on has gone.
  marks: f32,
}

// A noise whose contours are STRAIGHT: one value a corner of a lattice of triangles
// and a plane over each, so what is cut out of it has the broken edges of something brittle.
// x its value, yz its slope, which is one slope a triangle.
fn chipped(p: vec2f, layer: f32) -> vec3f {
  let s = p + (p.x + p.y) * 0.36602540;
  let i = floor(s);
  let q = s - i;
  let right = q.x > q.y;
  let a = variationHash(vec3f(i, layer));
  let b = variationHash(vec3f(i + select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), right), layer));
  let c = variationHash(vec3f(i + vec2f(1.0), layer));
  let g = select(vec2f(c - b, b - a), vec2f(b - a, c - b), right);
  return vec3f(a + dot(g, q), g + (g.x + g.y) * 0.36602540);
}

// How much of its coat a wall has here, under 0 where there is none: x that, yz its
// slope. \`weak\` is how poor the coat is at this place, \`fine\` how much of the
// smallest chips a pixel can still hold.
fn coatLeft(p: vec2f, weak: f32, fine: f32) -> vec3f {
  let wide = chipped(p / ${f(R.coat.patch)}, 1.0) * vec3f(1.0, vec2f(${f(1 / R.coat.patch)})) * 0.66;
  // The widest patches alone say no over most of a wall, and that is the whole cost of it.
  if (wide.x > weak + 0.06) {
    return vec3f(1.0, 0.0, 0.0);
  }
  let mid = chipped(p / ${f(R.coat.flake)} + 17.3, 2.0) * vec3f(1.0, vec2f(${f(1 / R.coat.flake)})) * 0.27;
  let small = chipped(p / ${f(R.coat.chip)} + 5.1, 3.0) * vec3f(1.0, vec2f(${f(1 / R.coat.chip)})) * 0.07;
  return wide + mid + mix(vec3f(0.035, 0.0, 0.0), small, fine) - vec3f(weak, 0.0, 0.0);
}

// Units laid in courses, every other one a half along. xy the slope of the face here,
// z the unit's own tone, w how much of the pixel is the joint.
fn laid(p: vec2f, foot: vec2f, unit: vec2f, joint: f32, arris: f32, tilt: f32, shade: f32) -> vec4f {
  let row = floor(p.y / unit.y);
  let x = p.x / unit.x + 0.5 * (row - 2.0 * floor(row * 0.5));
  let col = floor(x);
  let at = vec2f(x - col, p.y / unit.y - row);
  // Metres in from the unit's own edge, along and up.
  let e = (0.5 - abs(at - 0.5)) * unit;
  let own = vec3f(
    variationHash(vec3f(col, row, 11.0)), variationHash(vec3f(col, row, 12.0)), variationHash(vec3f(col, row, 13.0)));
  // How much of each a pixel can still hold. The lean goes first: the light's bands make a
  // step of it, and a step a pixel high crawls.
  let small = foot / unit;
  let most = max(small.x, small.y);
  let whole = 1.0 - smoothstep(0.25, 0.7, most);
  let edge = 1.0 - smoothstep(0.6, 1.8, max(foot.x, foot.y) / arris);
  var slope = (own.xy - 0.5) * tilt * (1.0 - smoothstep(0.14, 0.42, most));
  let near = vec2f(step(e.x, joint * 0.5 + arris), step(e.y, joint * 0.5 + arris));
  slope += near * sign(0.5 - at) * 0.85 * edge;
  // The share of this pixel's breadth that a joint covers, which is the joint's share of
  // the wall once several are in it.
  let f2 = max(foot, vec2f(1e-5));
  let cover = clamp(joint * 0.5 + f2 * 0.5 - e, vec2f(0.0), min(f2, vec2f(joint))) / f2;
  let seam = mix(cover, vec2f(joint) / unit, smoothstep(vec2f(0.35), vec2f(0.8), small));
  return vec4f(slope, 1.0 + (own.z - 0.5) * shade * whole, 1.0 - (1.0 - seam.x) * (1.0 - seam.y));
}

fn wallRelief(n: vec3f, kind: u32) -> WallRelief {
  var out = WallRelief(n, vec3f(1.0), 1.0, 1.0);
  let brick = kind == ${SURFACE_KINDS.indexOf("brick")}u;
  let mud = kind == ${SURFACE_KINDS.indexOf("mud")}u;
  if (!(brick || mud) || fragmentInputs.vWall <= 0.0) {
    return out;
  }
  let p = fragmentInputs.vPaint;
  let gx = dpdx(p);
  let gy = dpdy(p);
  // How far one pixel reaches over the wall, along and up.
  let foot = vec2f(length(vec2f(gx.x, gy.x)), length(vec2f(gx.y, gy.y)));
  // The wall's own two ways in the world: along it, level, and up it.
  let level = normalize(vec3f(-n.z, 0.0, n.x));
  let rise = cross(level, n);
  let along = level * select(-1.0, 1.0, dot(level, dpdx(fragmentInputs.vPosW)) * gx.x + dot(level, dpdy(fragmentInputs.vPosW)) * gy.x >= 0.0);
  let up = rise * select(-1.0, 1.0, rise.y >= 0.0);

  if (brick) {
    let face = laid(p, foot, ${v2(R.brick.unit)}, ${f(R.brick.joint)}, ${f(R.brick.arris)}, ${f(R.brick.tilt)}, ${f(R.brick.shade)});
    out.n = normalize(n - along * face.x - up * face.y);
    out.tone = vec3f(face.z * (1.0 - ${f(R.brick.recess)} * face.w));
    return out;
  }

  // --- a coat of mud over mud brick ---
  // Where it goes first: the arris at either end of a wall, the foot the rain splashes,
  // and some walls sooner than others.
  let inset = p.x - WALL_STRIDE * floor(p.x / WALL_STRIDE);
  let ends = select(1.0, 0.0, fragmentInputs.vWall > LONGEST_WALL);
  let corner = ends * (1.0 - smoothstep(0.0, ${f(R.coat.cornerReach)}, min(inset, fragmentInputs.vWall - inset)));
  let low = clamp(fragmentInputs.vBaked.z, 0.0, 1.0);
  let age = chipped(fragmentInputs.vPosW.xz / ${f(R.coat.ageMetres)}, 4.0).x - 0.5;
  let weak = ${f(R.coat.gone)} + ${f(R.coat.corner)} * corner + ${f(R.coat.foot)} * low * low + ${f(R.coat.age)} * age;
  let reach = max(foot.x, foot.y);
  let fine = 1.0 - smoothstep(${f(R.coat.chip * 0.35)}, ${f(R.coat.chip)}, reach);
  let coat = coatLeft(p, weak, fine);
  // Metres to the broken edge, on the slope there.
  let d = coat.x / max(length(coat.yz), 0.2);
  let bare = clamp(0.5 - d / max(reach, 1e-5), 0.0, 1.0);
  if (bare <= 0.0) {
    // The coat's own lip, rounded where it broke, and the coat whole past it.
    let lip = (1.0 - step(${f(R.coat.lip)}, d)) * (1.0 - smoothstep(${f(R.coat.lip)}, ${f(R.coat.lip * 3)}, reach));
    let fall = coat.yz / max(length(coat.yz), 1e-4) * 0.8 * lip;
    out.n = normalize(n - along * fall.x - up * fall.y);
    return out;
  }
  let face = laid(p, foot, ${v2(R.mud.unit)}, ${f(R.mud.joint)}, ${f(R.mud.arris)}, ${f(R.mud.tilt)}, ${f(R.mud.shade)});
  out.n = normalize(n - (along * face.x + up * face.y) * bare);
  out.tone = mix(vec3f(1.0), ${v3(R.mud.tone)} * face.z * (1.0 - ${f(R.mud.recess)} * face.w), bare);
  out.marks = 1.0 - bare;
  // The brick stands back behind the coat, and whatever of the coat is between it and the
  // light shades it: one look, that far toward the light.
  let toward = vec3f(dot(uniforms.lightDir, along), dot(uniforms.lightDir, up), dot(uniforms.lightDir, n));
  if (toward.z < 0.0) {
    let step2 = toward.xy / min(toward.z, -0.15) * ${f(R.coat.thick)};
    let over = coatLeft(p + step2, weak, fine);
    out.lit = 1.0 - bare * smoothstep(-0.5, 0.5, over.x / max(length(over.yz), 0.2) / max(reach, 1e-5));
  }
  return out;
}
`;
