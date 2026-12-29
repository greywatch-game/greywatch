/**
 * wgsl/celWall.ts — What stands proud on a wall and what has gone from it: brick laid
 * in courses, and a mud coat broken away from the brick under it, with the depth of both.
 * Owns: `CEL_WALL` (the chunk `celWall` in `WGSL_CHUNKS`), one function,
 * `wallRelief(n, kind)`, which hands back the normal the light is to see, what the
 * surface's colour is multiplied by, how much of the key reaches it and how much of the
 * painted marks lie on it.
 * Invariants: it is a function of where a pixel lies on its wall (`vPaint`, metres) and
 * of the wall's breadth (`vWall`, 0 on what is no wall: `world/paintLayout.ts` writes
 * both), so it stands still and is the same on every load. It declares nothing
 * (`wgsl/chunks.ts`' rule) and reads the names the world's variant declares. **Whatever is
 * smaller than a pixel goes to its own MEAN and never to nothing**, so a wall keeps
 * its value from the doorstep to the end of the street and nothing in it crawls. **The
 * mesh is the TOP of it and all of it is carved in**, so no part hides what the depth buffer
 * says is in front; how far a look goes in is `reliefMarch`'s, the Ground relief setting.
 * The geometry's facet still owns every shadow lookup: this is a fiction laid over it.
 * Never: samples a texture (the ground's variant is at the sixteen a stage may bind, and
 * the world's one short of it); moves a silhouette; is asked about a level face.
 * Contract: `docs/rendering.md`, "The walls' relief".
 */
import { CONFIG } from "../../config";
import { SURFACE_KINDS } from "../../world/surfaceKinds";

const R = CONFIG.graphics.wallRelief;
/** The slope a coat's noise has at a broken edge, on the whole: what turns it into metres. */
const EDGE_SLOPE = 0.7;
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

// What a course of units shows a pixel.
struct Laid {
  slope: vec2f,
  tone: f32,
  // How much of the pixel is the joint.
  seam: f32,
  lit: f32,
}

// Units laid in courses, every other one a half along, with the joints between them SLOTS
// \`deep\` metres back and here and there a unit whose own face is gone. \`eye\` is how far
// along and up the wall a look travels for a metre it goes in, \`sun\` how far for a metre back
// out toward the light. A slot's walls are straight, so where either ray meets one is
// worked out and not marched for.
fn laid(p: vec2f, foot: vec2f, unit: vec2f, joint: f32, arris: f32, tilt: f32, shade: f32,
  deep: f32, sunk: f32, hole: f32, eye: vec2f, sun: vec2f) -> Laid {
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
  let f2 = max(foot, vec2f(1e-5));
  let rim = joint * 0.5;
  var out = Laid((own.xy - 0.5) * tilt * (1.0 - smoothstep(0.14, 0.42, most)), 1.0 + (own.z - 0.5) * shade * whole, 0.0, 1.0);

  // The share of this pixel's breadth that a joint covers, which is the joint's share of
  // the wall once several are in it.
  let far = smoothstep(vec2f(0.35), vec2f(0.8), small);
  let cover = clamp(rim + f2 * 0.5 - e, vec2f(0.0), min(f2, vec2f(joint))) / f2;
  let seam = mix(cover, vec2f(joint) / unit, far);
  // Across the slot from its middle, and how much of it is the side of the unit beyond,
  // which is what a look from the side sees in place of the bed.
  let across = (at - step(vec2f(0.5), at)) * unit;
  let run = min(abs(eye) * deep, vec2f(joint));
  let side = mix(clamp((across * sign(eye) - (rim - run)) / f2 + 0.5, vec2f(0.0), vec2f(1.0)), run / joint, far) * step(vec2f(1e-4), run);
  // How much of the bed the unit on the light's side shades.
  let bed = across + eye * deep;
  let dark = min(abs(sun) * deep, vec2f(joint));
  let shut = mix(clamp((bed * sign(sun) - (rim - dark)) / f2 + 0.5, vec2f(0.0), vec2f(1.0)), dark / joint, far);
  // A side that is turned to the light has it, and one turned from it is dark by its own normal.
  let gone = seam * mix(shut, vec2f(0.0), side);
  out.seam = 1.0 - (1.0 - seam.x) * (1.0 - seam.y);
  out.lit = (1.0 - gone.x) * (1.0 - gone.y);

  let near = vec2f(step(e.x, rim + arris), step(e.y, rim + arris)) * (1.0 - cover);
  let lost = variationHash(vec3f(col, row, 14.0));
  if (lost < sunk && whole > 0.0 && out.seam < 1.0) {
    // The face gone: a box, seen into and shaded as the slot is.
    let back = hole * (0.45 + 0.55 * own.z) * whole;
    let box = unit * 0.5 - rim;
    let c = (at - 0.5) * unit;
    let travel = eye * back;
    let meets = (box - c * sign(travel)) / max(abs(travel), vec2f(1e-6));
    let t = min(min(meets.x, meets.y), 1.0);
    let lies = c + travel * max(t, 0.0);
    let over = abs(lies + sun * back * max(t, 0.0)) - box;
    let inside = 1.0 - out.seam;
    if (t < 1.0) {
      out.slope = mix(out.slope, select(vec2f(0.0, sign(eye.y)), vec2f(sign(eye.x), 0.0), meets.x < meets.y) * 1.8, inside);
    }
    out.lit *= 1.0 - inside * smoothstep(-0.5, 0.5, max(over.x / f2.x, over.y / f2.y));
    out.tone *= mix(1.0, 0.84, inside * whole);
  } else {
    out.slope += near * sign(0.5 - at) * 0.85 * edge;
  }
  out.slope += sign(eye) * cover * side * 1.8 * edge;
  return out;
}

// About how many metres of coat there are to the broken edge, under 0 past it. Off ONE slope
// and not the slope here, which is another in every triangle: a side measured by that has
// a tear in it down each line of the lattice, and a look falls through.
fn coatOver(coat: vec3f) -> f32 {
  return coat.x * ${f(1 / EDGE_SLOPE)};
}

// How far back the wall lies, 0 the coat's face and 1 the brick: its side runs out as it
// goes back, and further where the noise is gentle.
fn coatDeep(coat: vec3f) -> f32 {
  return clamp(-coatOver(coat) * ${f(1 / (R.coat.thick * R.coat.batter))}, 0.0, 1.0);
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
  let reach = max(foot.x, foot.y);
  // The wall's own two ways in the world: along it, level, and up it.
  let level = normalize(vec3f(-n.z, 0.0, n.x));
  let rise = cross(level, n);
  let along = level * select(-1.0, 1.0, dot(level, dpdx(fragmentInputs.vPosW)) * gx.x + dot(level, dpdy(fragmentInputs.vPosW)) * gy.x >= 0.0);
  let up = rise * select(-1.0, 1.0, rise.y >= 0.0);
  // The look into the wall and the light back out of it, over the wall for a metre of depth.
  // Both are held short of a graze, where either would run the length of the street.
  let v = normalize(uniforms.camPos - fragmentInputs.vPosW);
  let look = -vec2f(dot(v, along), dot(v, up)) / max(dot(v, n), 0.2) * uniforms.reliefMarch;
  let toward = vec3f(dot(uniforms.lightDir, along), dot(uniforms.lightDir, up), dot(uniforms.lightDir, n));
  let sun = toward.xy / min(toward.z, -0.15);

  if (brick) {
    let eye = look * (1.0 - smoothstep(${f(R.brick.joint * 0.5)}, ${f(R.brick.joint * 1.5)}, reach));
    let face = laid(p, foot, ${v2(R.brick.unit)}, ${f(R.brick.joint)}, ${f(R.brick.arris)}, ${f(R.brick.tilt)}, ${f(R.brick.shade)},
      ${f(R.brick.deep)}, ${f(R.brick.sunk)}, ${f(R.brick.hole)}, eye, sun);
    out.n = normalize(n - along * face.slope.x - up * face.slope.y);
    out.tone = vec3f(face.tone * (1.0 - ${f(R.brick.recess)} * face.seam));
    out.lit = face.lit;
    out.marks = 1.0 - face.seam;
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

  // Past the edge the look goes on IN, until it meets the coat's broken side or the brick
  // behind. What it meets is a slope over there, so nothing here moves with the eye
  // but what stands in front of what.
  let eye = look * (1.0 - smoothstep(${f(R.coat.thick * 0.5)}, ${f(R.coat.thick * 1.2)}, reach));
  let travel = eye * ${f(R.coat.thick)};
  var t = 1.0;
  var hit = coat;
  let steps = clamp(ceil(length(travel) * ${f(1 / 0.02)}), 1.0, 12.0);
  var above = 0.0;
  for (var i = 1.0; i <= steps; i += 1.0) {
    let to = i / steps;
    hit = coatLeft(p + travel * to, weak, fine);
    if (coatDeep(hit) < to) {
      // Halved, always keeping the side that is in the coat.
      t = to;
      for (var j = 0; j < 4; j++) {
        let mid = 0.5 * (above + t);
        let there = coatLeft(p + travel * mid, weak, fine);
        if (coatDeep(there) < mid) {
          t = mid;
          hit = there;
        } else {
          above = mid;
        }
      }
      break;
    }
    above = to;
  }
  let q = p + travel * t;
  let deep = coatDeep(hit);
  // The coat between here and the light, looked for on the way out: a side turned from it is
  // dark by its own normal.
  if (toward.z < 0.0) {
    var over = -1.0;
    for (var i = 0.0; i < 3.0; i += 1.0) {
      let s = t * i / 3.0;
      let there = coatLeft(q + sun * ((t - s) * ${f(R.coat.thick)}), weak, fine);
      over = max(over, (coatOver(there) + s * ${f(R.coat.thick * R.coat.batter)}) / max(reach, 1e-5));
    }
    out.lit = 1.0 - bare * smoothstep(-0.5, 0.5, over);
  }
  if (deep < 0.98) {
    let side = hit.yz * ${f(1 / (EDGE_SLOPE * R.coat.batter))};
    out.n = normalize(n - (along * side.x + up * side.y) * bare);
    out.tone = vec3f(mix(1.0, ${f(R.coat.core)}, bare));
    out.marks = 1.0 - bare;
    return out;
  }
  let brickEye = look * (1.0 - smoothstep(${f(R.mud.joint * 0.5)}, ${f(R.mud.joint * 1.5)}, reach));
  let face = laid(q, foot, ${v2(R.mud.unit)}, ${f(R.mud.joint)}, ${f(R.mud.arris)}, ${f(R.mud.tilt)}, ${f(R.mud.shade)},
    ${f(R.mud.deep)}, ${f(R.mud.sunk)}, ${f(R.mud.hole)}, brickEye, sun);
  // Close in under the edge the brick sees less of the sky.
  let under = smoothstep(-0.5, 0.5, (coatOver(hit) + ${f(R.coat.thick * 1.3)}) / max(reach, 1e-5));
  out.n = normalize(n - (along * face.slope.x + up * face.slope.y) * bare);
  out.tone = mix(vec3f(1.0), ${v3(R.mud.tone)} * face.tone * (1.0 - ${f(R.mud.recess)} * face.seam) * (1.0 - ${f(R.coat.cavity)} * under), bare);
  out.marks = 1.0 - bare;
  out.lit *= mix(1.0, face.lit, bare);
  return out;
}
`;
