/**
 * wgsl/celWall.ts — What stands proud on a wall, a beam or a roof and what has gone from
 * it: brick laid in courses; a coat of mud, limewash, plaster or render broken away from
 * what it was laid on; timber's planks, cuts and splits; slate lapped on slate; with the
 * depth of each.
 * Owns: `CEL_WALL` (the chunk `celWall` in `WGSL_CHUNKS`), one function,
 * `wallRelief(n, kind, backing)`, which hands back the normal the light is to see, what the
 * surface's colour is changed for and multiplied by, how much of the key reaches it and
 * how much of the painted marks lie on it.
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
 * the world's one short of it); moves a silhouette; is asked about a level face, but a
 * boarded one.
 * Contract: `docs/rendering.md`, "The walls' relief".
 */
import { CONFIG } from "../../config";
import { PAINT_PLANKED } from "../../world/paintLayout";
import { BACKINGS, SURFACE_KINDS, type Backing } from "../../world/surfaceKinds";

const R = CONFIG.graphics.wallRelief;
const T = R.timber;
/** The slope a coat's noise has at a broken edge, on the whole: what turns it into metres. */
const EDGE_SLOPE = 0.7;
const f = (v: number): string => v.toFixed(5);
const v2 = (v: readonly [number, number]): string => `vec2f(${f(v[0])}, ${f(v[1])})`;
const v3 = (v: readonly [number, number, number]): string => `vec3f(${v.map(f).join(", ")})`;

const rgb = (hex: string): string => `vec3f(${[1, 3, 5].map((at) => f(parseInt(hex.slice(at, at + 2), 16) / 255)).join(", ")})`;

/** One row a backing, `none`'s never read. */
const BACK_TABLE = BACKINGS.map((name) => {
  const b = R.backs[name === "none" ? "brick" : (name satisfies Backing)];
  return `WallBack(${v2(b.unit)}, ${[b.joint, b.arris, b.tilt, b.shade, b.deep, b.sunk, b.hole, b.recess, b.thick, b.gone].map(f).join(", ")}, ${rgb(b.color)}, vec4f(${b.core ? `${rgb(b.core)}, 1.0` : "vec3f(0.0), 0.0"}))`;
}).join(",\n  ");

export const CEL_WALL = `
// What a coat was laid on: \`CONFIG.graphics.wallRelief.backs\`, by \`BACKINGS\`.
struct WallBack {
  unit: vec2f,
  joint: f32,
  arris: f32,
  tilt: f32,
  shade: f32,
  deep: f32,
  sunk: f32,
  hole: f32,
  recess: f32,
  thick: f32,
  gone: f32,
  color: vec3f,
  // The coat's broken side, w 0 where it is the coat's own colour.
  core: vec4f,
}
const WALL_BACKS = array<WallBack, ${BACKINGS.length}>(
  ${BACK_TABLE});

struct WallRelief {
  n: vec3f,
  // A colour the surface has here in place of its own, and w how much of it.
  bare: vec4f,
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

// Every other course half a unit along.
fn halfBond(y: f32, high: f32) -> f32 {
  let row = floor(y / high);
  return 0.5 * (row - 2.0 * floor(row * 0.5));
}

// Units laid in courses, each row \`slip\` of a unit along, with the joints between them SLOTS
// \`deep\` metres back and here and there a unit whose own face is gone. \`eye\` is how far
// along and up the wall a look travels for a metre it goes in, \`sun\` how far for a metre back
// out toward the light. A slot's walls are straight, so where either ray meets one is
// worked out and not marched for.
fn laid(p: vec2f, slip: f32, foot: vec2f, unit: vec2f, joint: f32, arris: f32, tilt: f32, shade: f32,
  deep: f32, sunk: f32, hole: f32, eye: vec2f, sun: vec2f) -> Laid {
  let row = floor(p.y / unit.y);
  let x = p.x / unit.x + slip;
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

// How far back the wall lies, 0 the coat's face and 1 what is behind it: its side runs out as it
// goes back, and further where the noise is gentle. \`thick\` is the coat's, metres.
fn coatDeep(coat: vec3f, thick: f32) -> f32 {
  return clamp(-coatOver(coat) / (thick * ${f(R.coat.batter)}), 0.0, 1.0);
}

// Wood: a boarded face is planks with a gap between each two; a beam has its arrises
// eased, an adze's cuts down it and splits along its grain.
fn timbered(p: vec2f, foot: vec2f, eye: vec2f, sun: vec2f) -> Laid {
  let reach = max(foot.x, foot.y);
  var out = Laid(vec2f(0.0), 1.0, 0.0, 1.0);
  var grain = p;
  if (p.y > ${f(PAINT_PLANKED * 0.9)}) {
    let up = p.y - ${f(PAINT_PLANKED)};
    let plank = floor(up / PLANK.x);
    let own = plankOwn(plank);
    out = laid(vec2f(p.x, up), own * 7.0 / PLANK.y, foot, PLANK.yx, ${[T.plank.joint, T.plank.arris, T.plank.tilt, T.plank.shade, T.plank.deep, T.plank.sunk, T.plank.hole].map(f).join(", ")}, eye, sun);
    grain = vec2f(p.x + own * 31.0, up);
  } else {
    // In from the one long edge, and from the other.
    let near = p.y - BOARD_STRIDE * floor(p.y / BOARD_STRIDE);
    let far = fragmentInputs.vWall - near;
    let ease = min(${f(T.arris)}, fragmentInputs.vWall * 0.2);
    let held = 1.0 - smoothstep(0.6, 1.8, foot.y / ease);
    out.slope.y = (step(near, ease) - step(far, ease)) * 0.75 * held;
  }
  // The adze's cuts, which the light takes one at a time.
  let hewn = vec2f(${f(1 / T.hewn[0])}, ${f(1 / T.hewn[1])});
  let cut = 1.0 - smoothstep(0.12, 0.4, max(foot.x * hewn.x, foot.y * hewn.y));
  if (cut > 0.0) {
    let face = chipped(grain * hewn, 6.0);
    out.slope += face.yz * vec2f(0.25, 1.0) * ${f(T.hew)} * cut;
  }
  // A split: one lane of the grain in some, its two sides running out to nothing.
  let fine = 1.0 - smoothstep(0.5, 1.4, foot.y / ${f(T.split.wide)});
  if (fine > 0.0) {
    let lane = floor(grain.y / ${f(T.split.lane)});
    let s = grain.x / ${f(T.split.run)} + variationHash(vec3f(lane, 21.0, 5.0));
    let run = floor(s);
    if (variationHash(vec3f(lane, run, 22.0)) < ${f(T.split.often)}) {
      let u = s - run;
      let kink = variationHash(vec3f(lane, run, 23.0));
      let line = (lane + 0.3 + 0.4 * kink) * ${f(T.split.lane)} + (abs(fract(u * 1.7 + kink) - 0.5) - 0.25) * 0.016;
      let wide = ${f(T.split.wide * 0.5)} * clamp(u * (1.0 - u) * 5.0, 0.0, 1.0);
      let off = grain.y - line;
      let gap = clamp((wide - abs(off)) / foot.y + 0.5, 0.0, 1.0) * step(1e-5, wide) * fine;
      out.tone *= 1.0 - ${f(T.split.dark)} * gap;
      out.lit *= 1.0 - gap;
      out.slope.y += sign(off) * 0.7 * step(abs(off), wide + 0.005) * (1.0 - gap) * step(4e-4, wide) * fine;
    }
  }
  return out;
}

// Slate, each course lapped over the one below, so a face runs back as it goes up to where
// the next one's foot stands over it.
fn slated(p: vec2f, foot: vec2f, eye: vec2f, sun: vec2f) -> Laid {
  let unit = ${v2(R.slate.unit)};
  var row = floor(p.y / unit.y);
  // Some hang lower than their course, so the one above may be here already.
  let over = floor(p.x / unit.x + halfBond(p.y + unit.y, unit.y));
  let hang = variationHash(vec3f(over, row + 1.0, 31.0));
  var top = (row + 1.0) * unit.y - ${f(R.slate.ragged)} * hang * hang;
  if (p.y >= top) {
    row += 1.0;
    top += unit.y;
  }
  let x = p.x / unit.x + 0.5 * (row - 2.0 * floor(row * 0.5));
  let col = floor(x);
  let own = vec3f(
    variationHash(vec3f(col, row, 32.0)), variationHash(vec3f(col, row, 33.0)), variationHash(vec3f(col, row, 34.0)));
  let small = foot / unit;
  let most = max(small.x, small.y);
  let whole = 1.0 - smoothstep(0.25, 0.7, most);
  let sharp = 1.0 - smoothstep(0.35, 0.8, small.y);
  let f2 = max(foot, vec2f(1e-5));
  var out = Laid((own.xy - 0.5) * ${f(R.slate.tilt)} * (1.0 - smoothstep(0.14, 0.42, most)), 1.0 + (own.z - 0.5) * ${f(R.slate.shade)} * whole, 0.0, 1.0);
  // The side of it, and the foot of the slate above as a look from below meets it.
  let e = (0.5 - abs(x - col - 0.5)) * unit.x;
  let beside = mix(clamp((${f(R.slate.joint * 0.5)} - e) / f2.x + 0.5, 0.0, 1.0), ${f(R.slate.joint / R.slate.unit[0])}, smoothstep(0.35, 0.8, small.x));
  let below = top - p.y;
  let rise = clamp(${f(R.slate.lap)} * max(eye.y, 0.0), 0.0, unit.y * 0.5);
  let butt = mix(clamp((rise - below) / f2.y + 0.5, 0.0, 1.0) * step(1e-4, rise), rise / unit.y, 1.0 - sharp);
  // What that foot shades, and the dark line under it whichever way the light is.
  let shade = clamp(${f(R.slate.lap)} * max(sun.y, 0.0) + rise, 0.0, unit.y);
  out.lit = 1.0 - (1.0 - butt) * mix(clamp((shade - below) / f2.y + 0.5, 0.0, 1.0) * step(1e-4, shade - rise), (shade - rise) / unit.y, 1.0 - sharp);
  let line = mix(clamp((rise + 0.008 - below) / f2.y + 0.5, 0.0, 1.0), (rise + 0.008) / unit.y, 1.0 - sharp) * (1.0 - butt);
  out.seam = max(beside, line);
  out.slope = mix(out.slope, vec2f(0.0, 1.8 * sharp), butt);
  // One slid off: what it lay on, in the dark.
  if (variationHash(vec3f(col, row, 35.0)) < ${f(R.slate.gone)}) {
    out.tone *= 1.0 - 0.6 * whole;
    out.lit *= 1.0 - 0.7 * whole;
  }
  return out;
}

fn wallRelief(n: vec3f, kind: u32, backing: u32) -> WallRelief {
  var out = WallRelief(n, vec4f(0.0), vec3f(1.0), 1.0, 1.0);
  let brick = kind == ${SURFACE_KINDS.indexOf("brick")}u;
  // Under a coat of its own mud a brick is that mud's colour, whatever it is on this house.
  let mud = kind == ${SURFACE_KINDS.indexOf("mud")}u;
  let timber = kind == ${SURFACE_KINDS.indexOf("timber")}u;
  let slate = kind == ${SURFACE_KINDS.indexOf("slate")}u;
  if (!(brick || timber || slate || backing > 0u) || fragmentInputs.vWall <= 0.0) {
    return out;
  }
  let p = fragmentInputs.vPaint;
  let gx = dpdx(p);
  let gy = dpdy(p);
  // How far one pixel reaches over the wall, along and up.
  let foot = vec2f(length(vec2f(gx.x, gy.x)), length(vec2f(gx.y, gy.y)));
  let reach = max(foot.x, foot.y);
  // The wall's own two ways in the world: along it, level, and up it.
  let px = dpdx(fragmentInputs.vPosW);
  let py = dpdy(fragmentInputs.vPosW);
  let level = normalize(vec3f(-n.z, 0.0, n.x) + vec3f(0.0, 0.0, 1e-6));
  let rise = cross(level, n);
  var along = level * select(-1.0, 1.0, dot(level, px) * gx.x + dot(level, py) * gy.x >= 0.0);
  var up = rise * select(-1.0, 1.0, rise.y >= 0.0);
  if (timber) {
    // A board runs whichever way it was cut: the ways its own metres grow.
    let r1 = cross(py, n);
    let r2 = cross(n, px);
    let turn = select(-1.0, 1.0, dot(px, r1) >= 0.0);
    along = normalize((r1 * gx.x + r2 * gy.x) * turn + n * 1e-9);
    up = normalize((r1 * gx.y + r2 * gy.y) * turn + n * 1e-9);
  }
  // The look into the wall and the light back out of it, over the wall for a metre of depth.
  // Both are held short of a graze, where either would run the length of the street.
  let v = normalize(uniforms.camPos - fragmentInputs.vPosW);
  let look = -vec2f(dot(v, along), dot(v, up)) / max(dot(v, n), 0.2) * uniforms.reliefMarch;
  let toward = vec3f(dot(uniforms.lightDir, along), dot(uniforms.lightDir, up), dot(uniforms.lightDir, n));
  let sun = toward.xy / min(toward.z, -0.15);

  if (brick) {
    let eye = look * (1.0 - smoothstep(${f(R.brick.joint * 0.5)}, ${f(R.brick.joint * 1.5)}, reach));
    let face = laid(p, halfBond(p.y, ${f(R.brick.unit[1])}), foot, ${v2(R.brick.unit)}, ${f(R.brick.joint)}, ${f(R.brick.arris)}, ${f(R.brick.tilt)}, ${f(R.brick.shade)},
      ${f(R.brick.deep)}, ${f(R.brick.sunk)}, ${f(R.brick.hole)}, eye, sun);
    out.n = normalize(n - along * face.slope.x - up * face.slope.y);
    out.tone = vec3f(face.tone * (1.0 - ${f(R.brick.recess)} * face.seam));
    out.lit = face.lit;
    out.marks = 1.0 - face.seam;
    return out;
  }

  if (timber || slate) {
    var face: Laid;
    var dark = ${f(T.plank.recess)};
    if (timber) {
      face = timbered(p, foot, look * (1.0 - smoothstep(${f(T.plank.joint * 0.5)}, ${f(T.plank.joint * 1.5)}, reach)), sun);
    } else {
      face = slated(p, foot, look * (1.0 - smoothstep(${f(R.slate.lap)}, ${f(R.slate.lap * 3)}, reach)), sun);
      dark = ${f(R.slate.recess)};
    }
    out.n = normalize(n - along * face.slope.x - up * face.slope.y);
    out.tone = vec3f(face.tone * (1.0 - dark * face.seam));
    out.lit = face.lit;
    out.marks = 1.0 - face.seam;
    return out;
  }

  // --- a coat, over what it was laid on ---
  let back = WALL_BACKS[backing];
  // Where it goes first: the arris at either end of a wall, the foot the rain splashes,
  // and some walls sooner than others.
  let inset = p.x - WALL_STRIDE * floor(p.x / WALL_STRIDE);
  let ends = select(1.0, 0.0, fragmentInputs.vWall > LONGEST_WALL);
  let corner = ends * (1.0 - smoothstep(0.0, ${f(R.coat.cornerReach)}, min(inset, fragmentInputs.vWall - inset)));
  let low = clamp(fragmentInputs.vBaked.z, 0.0, 1.0);
  let age = chipped(fragmentInputs.vPosW.xz / ${f(R.coat.ageMetres)}, 4.0).x - 0.5;
  let weak = back.gone + ${f(R.coat.corner)} * corner + ${f(R.coat.foot)} * low * low + ${f(R.coat.age)} * age;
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

  // Past the edge the look goes on IN, until it meets the coat's broken side or what
  // is behind. What it meets is a slope over there, so nothing here moves with the eye
  // but what stands in front of what.
  let eye = look * (1.0 - smoothstep(back.thick * 0.5, back.thick * 1.2, reach));
  let travel = eye * back.thick;
  var t = 1.0;
  var hit = coat;
  let steps = clamp(ceil(length(travel) * ${f(1 / 0.02)}), 1.0, 12.0);
  var above = 0.0;
  for (var i = 1.0; i <= steps; i += 1.0) {
    let to = i / steps;
    hit = coatLeft(p + travel * to, weak, fine);
    if (coatDeep(hit, back.thick) < to) {
      // Halved, always keeping the side that is in the coat.
      t = to;
      for (var j = 0; j < 4; j++) {
        let mid = 0.5 * (above + t);
        let there = coatLeft(p + travel * mid, weak, fine);
        if (coatDeep(there, back.thick) < mid) {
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
  let deep = coatDeep(hit, back.thick);
  // The coat between here and the light, looked for on the way out: a side turned from it is
  // dark by its own normal.
  if (toward.z < 0.0) {
    var over = -1.0;
    for (var i = 0.0; i < 3.0; i += 1.0) {
      let s = t * i / 3.0;
      let there = coatLeft(q + sun * ((t - s) * back.thick), weak, fine);
      over = max(over, (coatOver(there) + s * back.thick * ${f(R.coat.batter)}) / max(reach, 1e-5));
    }
    out.lit = 1.0 - bare * smoothstep(-0.5, 0.5, over);
  }
  if (deep < 0.98) {
    let side = hit.yz * ${f(1 / (EDGE_SLOPE * R.coat.batter))};
    out.n = normalize(n - (along * side.x + up * side.y) * bare);
    let own = select(back.core.w, 0.0, mud);
    out.bare = vec4f(back.core.rgb, own * bare);
    out.tone = vec3f(mix(1.0, ${f(R.coat.core)}, bare * (1.0 - own)));
    out.marks = 1.0 - bare;
    return out;
  }
  let backEye = look * (1.0 - smoothstep(back.joint * 0.5, back.joint * 1.5, reach));
  let face = laid(q, halfBond(q.y, back.unit.y), foot, back.unit, back.joint, back.arris, back.tilt, back.shade, back.deep, back.sunk, back.hole, backEye, sun);
  // Close in under the edge it sees less of the sky.
  let under = smoothstep(-0.5, 0.5, (coatOver(hit) + back.thick * 1.3) / max(reach, 1e-5));
  out.n = normalize(n - (along * face.slope.x + up * face.slope.y) * bare);
  out.bare = vec4f(back.color, select(bare, 0.0, mud));
  out.tone = mix(vec3f(1.0), select(vec3f(1.0), ${v3(R.tone)}, mud) * face.tone * (1.0 - back.recess * face.seam) * (1.0 - ${f(R.coat.cavity)} * under), bare);
  out.marks = 1.0 - bare;
  out.lit *= mix(1.0, face.lit, bare);
  return out;
}
`;
