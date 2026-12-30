/**
 * wgsl/celWall.ts — What stands proud on a wall, a beam or a roof and what has gone from
 * it: brick laid in courses, and stone laid as it came; a coat of mud, limewash, plaster or
 * render broken away from what it was laid on, and concrete from its bars; timber's planks,
 * cuts and splits; slate lapped on slate; with the depth of each.
 * Owns: `CEL_WALL` (the chunk `celWall` in `WGSL_CHUNKS`), one function,
 * `wallRelief(n, kind, backing)`, which hands back the normal the light is to see, what the
 * surface's colour is changed for and multiplied by, how much of the key reaches it and
 * how much of the painted marks lie on it.
 * Invariants: it is a function of where a pixel lies on its wall (`vPaint`, metres) and
 * of which wall that is (`vWall`, its row in `wallRuns`; a board's or a slope of slate's is its
 * breadth, and 0 is none of them: `world/paintLayout.ts` writes both), so it stands still and is
 * the same on every load. It declares nothing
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
import { ACROSS_BITS, COUNT_BITS, UP_BITS } from "../../world/wallRuns";

const R = CONFIG.graphics.wallRelief;
const T = R.timber;
const WET = R.water;
const SOOT = R.soot;
/** The slope a coat's noise has at a broken edge, on the whole: what turns it into metres. */
const EDGE_SLOPE = 0.7;
const f = (v: number): string => v.toFixed(5);
const v2 = (v: readonly [number, number]): string => `vec2f(${f(v[0])}, ${f(v[1])})`;
const v3 = (v: readonly [number, number, number]): string => `vec3f(${v.map(f).join(", ")})`;

const rgb = (hex: string): string => `vec3f(${[1, 3, 5].map((at) => f(parseInt(hex.slice(at, at + 2), 16) / 255)).join(", ")})`;

/** One row a backing, `none`'s never read. */
const BACK_TABLE = BACKINGS.map((name) => {
  const b = R.backs[name === "none" ? "brick" : (name satisfies Backing)];
  const [wild, round] = "wild" in b ? [b.wild, b.round] : [0, 0];
  return `WallBack(${v2(b.unit)}, ${[b.joint, b.arris, b.tilt, b.shade, b.deep, b.sunk, b.hole, b.recess, b.thick, b.gone, wild, round].map(f).join(", ")}, ${rgb(b.color)}, vec4f(${b.core ? `${rgb(b.core)}, 1.0` : "vec3f(0.0), 0.0"}))`;
}).join(",\n  ");

export const CEL_WALL = `
// What a wall is built of: \`CONFIG.graphics.wallRelief.backs\`, by \`BACKINGS\`.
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
  // 0 for what is laid to a gauge: how far a stone's joints stray, and how much of its
  // corners is gone, metres.
  wild: f32,
  round: f32,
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
// slope. \`weak\` is how poor the coat is at this place and \`pull\` how fast that grows along
// and up, \`fine\` how much of the smallest chips a pixel can still hold.
fn coatLeft(p: vec2f, weak: f32, pull: vec2f, fine: f32) -> vec3f {
  let wide = chipped(p / ${f(R.coat.patch)}, 1.0) * vec3f(1.0, vec2f(${f(1 / R.coat.patch)})) * 0.66;
  // The widest patches alone say no over most of a wall, and that is the whole cost of it.
  if (wide.x > weak + 0.06) {
    return vec3f(1.0, 0.0, 0.0);
  }
  let mid = chipped(p / ${f(R.coat.flake)} + 17.3, 2.0) * vec3f(1.0, vec2f(${f(1 / R.coat.flake)})) * 0.27;
  let small = chipped(p / ${f(R.coat.chip)} + 5.1, 3.0) * vec3f(1.0, vec2f(${f(1 / R.coat.chip)})) * 0.07;
  return wide + mid + mix(vec3f(0.035, 0.0, 0.0), small, fine) - vec3f(weak, pull);
}

// What water has done to a wall at one place: how much poorer it is and how fast that
// grows along and up, and the stain on it, 0 to 1. And what a fire has: the soot.
struct Wet {
  weak: f32,
  pull: vec2f,
  stain: f32,
  soot: f32,
}

// The water down wall \`number\` of \`wallRuns\` (\`world/wallRuns.ts\`) at \`x\`, metres from its left
// end and its foot.
fn wetted(row: vec4u, x: vec2f, foot: f32) -> Wet {
  var out = Wet(0.0, vec2f(0.0), 0.0, 0.0);
  let across = (row.w >> ${UP_BITS}u) & ${2 ** ACROSS_BITS - 1}u;
  let up = row.w & ${2 ** UP_BITS - 1}u;
  if (across == 0u) {
    return out;
  }
  let c = vec2u(clamp(floor(x / ${v2(WET.cell)}), vec2f(0.0), vec2f(f32(across), f32(up)) - 1.0));
  let at = wallRuns[0].x + (row.w >> ${ACROSS_BITS + UP_BITS}u) + c.y * across + c.x;
  let word = wallRuns[at >> 2u][at & 3u];
  let first = word >> ${COUNT_BITS}u;
  // A stain is a faint wash with a few darker streaks down it, no two one breadth.
  let ragged = chipped(x * vec2f(9.0, 2.6), 23.0).x - 0.5;
  let lanes = x.x * ${f(1 / WET.lane)} + (chipped(x * vec2f(5.0, 0.8), 24.0).x - 0.5) * 2.4;
  let lane = floor(lanes);
  let aside = abs(lanes - lane - 0.5) * 2.0;
  let seed = f32(row.x & 255u);
  let own = vec3f(variationHash(vec3f(lane, seed, 21.0)), variationHash(vec3f(lane, seed, 22.0)), variationHash(vec3f(lane, seed, 25.0)));
  let told = 1.0 - smoothstep(0.3, 0.9, foot * ${f(1 / WET.lane)});
  for (var i = first; i < first + (word & ${2 ** COUNT_BITS - 1}u); i++) {
    // Where it starts, how far down it goes; and how hard, with which way is PAST the end of
    // what it runs off: -1 or 1, and 0 for an eave, which has none. 2 is no water.
    let run = bitcast<vec4f>(wallRuns[i]);
    let way = floor(run.w * 0.5) - 1.0;
    let much = run.w - 2.0 * (way + 1.0);
    let d = x - run.xy;
    if (way == 2.0) {
      // Soot: up from a fire \`much\` metres to either side, broader and thinner as it goes, in
      // tongues, and a little of it round the sides of what it came out of. A mantel cuts it
      // off short, in the thick of it.
      if (d.y > run.z) {
        continue;
      }
      let t = d.y / (${f(SOOT.rise[0])} + ${f(SOOT.rise[1])} * much);
      let lick = chipped(d / much * vec2f(1.7, 0.55) + run.xy, 26.0).x * 0.7 + chipped(d / much * vec2f(4.6, 1.5) + run.yx, 27.0).x * 0.3;
      let edge = 1.0 - abs(d.x) / (much * (1.05 + 0.6 * max(t, 0.0)));
      let thick = clamp(edge * 1.5 + (lick - 0.5) * 1.3, 0.0, 1.0);
      let thin = 1.0 - smoothstep(0.0, min(0.2 + 1.3 * lick, 1.0), max(t, -d.y / much));
      // In four tones, each worked into the next, as a brush leaves it; and from where one is
      // under a pixel, their mean.
      let tones = thick * thin * 4.0;
      let edged = clamp((fract(tones) - 0.5) / clamp(foot * 5.0 / much, 0.45, 1.0) + 0.5, 0.0, 1.0);
      out.soot = max(out.soot, (floor(tones) + edged) * 0.25 * mix(0.6, 0.88, clamp(much * 2.0, 0.0, 1.0)));
      continue;
    }
    let wide = ${f(WET.wide[0])} + ${f(WET.wide[1])} * much;
    let fall = -d.y;
    let side = 1.0 - abs(d.x) / wide;
    if (side <= 0.0 || fall <= ${f(-WET.rise)} || fall >= run.z) {
      continue;
    }
    // How poor the coat is: a wedge, so its contours are straight, as the coat's own are, and
    // one that comes to its worst a hand below, or the break has a ruled top.
    let hard = ${f(WET.weak)} * much;
    let climb = (fall + ${f(WET.rise)}) * ${f(1 / (WET.rise * 2))};
    let sink = (run.z - fall) / (run.z - ${f(WET.rise)});
    let tall = min(climb, sink);
    out.weak += hard * side * tall;
    out.pull += hard * vec2f(-sign(d.x) * tall / wide, side * select(1.0 / (run.z - ${f(WET.rise)}), ${f(-1 / (WET.rise * 2))}, climb < sink));
    // Past the end nothing hangs level: the further out, the lower the wet begins.
    let past = max(select(d.x * way, abs(d.x), way == 0.0), 0.0);
    // An eave's has no edge to hug: it comes from wherever the wet found a way.
    let start = select(past * 2.6, past * 1.3 + (ragged + 0.5) * 0.35, way == 0.0);
    let gone = (fall - start) / max(run.z - start, 0.05);
    if (gone <= 0.0 || gone >= 1.0) {
      continue;
    }
    let reach = max(foot, 0.002) / wide;
    let soft = select(vec2f(0.05, 0.5), vec2f(0.35, 0.3), way == 0.0);
    let wash = clamp((side - gone * (0.9 + ragged) - 0.12 - ragged * 0.3) / (reach + soft.x) + soft.y, 0.0, 1.0)
      * clamp(gone * 22.0, 0.0, 1.0) * (1.0 - gone) * 0.7;
    // A streak: thin where it starts, broadest a little under that, and drawn out to nothing.
    let head = start + own.x * 0.09 * (1.0 + 2.0 * past / wide);
    let share = (fall - head) / max(run.z * (0.25 + 0.75 * own.y) * (0.45 + 0.55 * side) - head, 0.04);
    let broad = (0.25 + 0.7 * own.z) * min(share * 7.0, 1.0) * sqrt(max(1.0 - share, 0.0));
    let streak = clamp((broad - aside) / max(foot * ${f(2 / WET.lane)}, 0.06) + 0.5, 0.0, 1.0)
      * step(0.0, share) * (1.0 - 0.75 * share) * (0.35 + 0.65 * own.y) * step(0.02, side);
    let deep = mix(wash * 0.35, streak, told);
    out.stain = max(out.stain, (1.0 - (1.0 - wash) * (1.0 - 0.95 * clamp(deep, 0.0, 1.0))) * min(much, 1.0));
  }
  return out;
}

// How many more units have lost their faces there: asked at a unit's own MIDDLE, or half of
// one has and half has not.
fn fallen(row: vec4u, middle: vec2f) -> f32 {
  return wetted(row, middle, 0.0).weak * ${f(WET.sunk / WET.weak)};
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

// One unit of a wall: which it is, how big, and where in it this is, metres from its middle.
struct Unit {
  id: vec2f,
  size: vec2f,
  at: vec2f,
}

// What a unit and the joints round it show. The joints are SLOTS \`deep\` metres back, and here
// and there a unit's own face is gone. \`eye\` is how far along and up the wall a look travels
// for a metre it goes in, \`sun\` how far for a metre back out toward the light. A slot's
// walls are straight, so where either ray meets one is worked out and not marched for.
fn faced(cell: Unit, foot: vec2f, joint: f32, arris: f32, round: f32, tilt: f32, shade: f32,
  deep: f32, sunk: f32, hole: f32, eye: vec2f, sun: vec2f) -> Laid {
  let unit = cell.size;
  // Metres in from its own edge, along and up, and across the nearest joint from its middle.
  let e = unit * 0.5 - abs(cell.at);
  let across = cell.at - sign(cell.at) * unit * 0.5;
  let own = vec3f(
    variationHash(vec3f(cell.id, 11.0)), variationHash(vec3f(cell.id, 12.0)), variationHash(vec3f(cell.id, 13.0)));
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
  // How much of the slot is the side of the unit beyond, which is what a look from the side
  // sees in place of the bed.
  let run = min(abs(eye) * deep, vec2f(joint));
  let side = mix(clamp((across * sign(eye) - (rim - run)) / f2 + 0.5, vec2f(0.0), vec2f(1.0)), run / joint, far) * step(vec2f(1e-4), run);
  // How much of the bed the unit on the light's side shades.
  let bed = across + eye * deep;
  let dark = min(abs(sun) * deep, vec2f(joint));
  let shut = mix(clamp((bed * sign(sun) - (rim - dark)) / f2 + 0.5, vec2f(0.0), vec2f(1.0)), dark / joint, far);
  // A side that is turned to the light has it, and one turned from it is dark by its own normal.
  let gone = seam * mix(shut, vec2f(0.0), side);
  // A corner that is gone is the joint's too.
  let bevel = clamp((round - (e.x + e.y - joint)) / max(foot.x, foot.y) + 0.5, 0.0, 1.0) * step(1e-5, round) * whole;
  out.seam = 1.0 - (1.0 - seam.x) * (1.0 - seam.y) * (1.0 - bevel);
  out.lit = (1.0 - gone.x) * (1.0 - gone.y);

  let near = vec2f(step(e.x, rim + arris), step(e.y, rim + arris)) * (1.0 - cover);
  let lost = variationHash(vec3f(cell.id, 14.0));
  if (lost < sunk && whole > 0.0 && out.seam < 1.0) {
    // The face gone: a box, seen into and shaded as the slot is.
    let back = hole * (0.45 + 0.55 * own.z) * whole;
    let box = unit * 0.5 - rim;
    let c = cell.at;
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
    out.slope += near * sign(-cell.at) * 0.85 * edge;
  }
  out.slope += sign(eye) * cover * side * 1.8 * edge;
  return out;
}

// Units laid in courses to a gauge, each row \`slip\` of a unit along.
fn laid(p: vec2f, slip: f32, unit: vec2f) -> Unit {
  let row = floor(p.y / unit.y);
  let x = p.x / unit.x + slip;
  let col = floor(x);
  return Unit(vec2f(col, row), unit, (vec2f(x - col, p.y / unit.y - row) - 0.5) * unit);
}

// Where one joint lies, in units: a whole number and as far off it as \`wild\` lets it stray.
fn strayed(k: f32, line: f32, layer: f32, wild: f32) -> f32 {
  return k + (variationHash(vec3f(k, line, layer)) - 0.5) * wild;
}

// Stone laid as it came: no two courses one height, no two stones one length, and no joint
// quite straight.
fn masoned(p: vec2f, back: WallBack) -> Unit {
  let bend = (chipped(p / (back.unit.x * 1.3), 8.0).x - 0.5) * back.wild * 0.16;
  let q = p + vec2f(-bend, bend) * back.unit;
  let v = q.y / back.unit.y;
  var row = floor(v);
  var low = strayed(row, 3.0, 9.0, back.wild);
  var high = strayed(row + 1.0, 3.0, 9.0, back.wild);
  if (v < low) {
    row -= 1.0;
    high = low;
    low = strayed(row, 3.0, 9.0, back.wild);
  } else if (v >= high) {
    row += 1.0;
    low = high;
    high = strayed(row + 1.0, 3.0, 9.0, back.wild);
  }
  // A course of long stones and a course of short, and none starting where the last one did.
  let long = back.unit.x * (1.0 + (variationHash(vec3f(row, 5.0, 9.0)) - 0.5) * back.wild);
  let u = q.x / long + variationHash(vec3f(row, 6.0, 9.0)) * 7.0;
  var col = floor(u);
  var left = strayed(col, row, 10.0, back.wild);
  var right = strayed(col + 1.0, row, 10.0, back.wild);
  if (u < left) {
    col -= 1.0;
    right = left;
    left = strayed(col, row, 10.0, back.wild);
  } else if (u >= right) {
    col += 1.0;
    left = right;
    right = strayed(col + 1.0, row, 10.0, back.wild);
  }
  let size = vec2f((right - left) * long, (high - low) * back.unit.y);
  return Unit(vec2f(col, row), size, vec2f((u - (left + right) * 0.5) * long, (v - (low + high) * 0.5) * back.unit.y));
}

// What a wall is built of, as its backing says it is laid.
// \`row\` and \`x\` are \`wetted\`'s.
fn built(p: vec2f, back: WallBack, row: vec4u, x: vec2f, foot: vec2f, eye: vec2f, sun: vec2f) -> Laid {
  var cell: Unit;
  if (back.wild > 0.0) {
    cell = masoned(p, back);
  } else {
    cell = laid(p, halfBond(p.y, back.unit.y), back.unit);
  }
  return faced(cell, foot, back.joint, back.arris, back.round, back.tilt, back.shade, back.deep, back.sunk + fallen(row, x - cell.at), back.hole, eye, sun);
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
    out = faced(laid(vec2f(p.x, up), own * 7.0 / PLANK.y, PLANK.yx), foot, ${[T.plank.joint, T.plank.arris, 0, T.plank.tilt, T.plank.shade, T.plank.deep, T.plank.sunk, T.plank.hole].map(f).join(", ")}, eye, sun);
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

const REBAR = ${BACKINGS.indexOf("rebar")}u;

// Metres from the middle of the nearest upright bar and of the nearest level one.
fn barred(p: vec2f) -> vec2f {
  return (fract(p / ${f(R.bars.pitch)}) - 0.5) * ${f(R.bars.pitch)};
}

fn wallRelief(n: vec3f, kind: u32, backing: u32) -> WallRelief {
  var out = WallRelief(n, vec4f(0.0), vec3f(1.0), 1.0, 1.0);
  let brick = kind == ${SURFACE_KINDS.indexOf("brick")}u;
  // Under a coat of its own mud a brick is that mud's colour, whatever it is on this house.
  let mud = kind == ${SURFACE_KINDS.indexOf("mud")}u;
  let timber = kind == ${SURFACE_KINDS.indexOf("timber")}u;
  let slate = kind == ${SURFACE_KINDS.indexOf("slate")}u;
  if (fragmentInputs.vWall <= 0.0) {
    return out;
  }
  let p = fragmentInputs.vPaint;
  if (!(brick || timber || slate || backing > 0u)) {
    // A wall with no relief of its own, a hearth's back or a lintel, has a number all the same
    // if it is of a kind that can have: a fire blackens it, and nothing else is told of it.
    if (kind == ${SURFACE_KINDS.indexOf("stone")}u || kind == ${SURFACE_KINDS.indexOf("plaster")}u || kind == ${SURFACE_KINDS.indexOf("concrete")}u) {
      let row = wallRuns[u32(fragmentInputs.vWall + 0.5)];
      out.tone = mix(vec3f(1.0), ${v3(SOOT.dark)}, wetted(row, p - bitcast<vec2f>(row.xy), length(vec2f(dpdx(p.x), dpdy(p.x)))).soot);
    }
    return out;
  }
  let gx = dpdx(p);
  let gy = dpdy(p);
  // How far one pixel reaches over the wall, along and up.
  let foot = vec2f(length(vec2f(gx.x, gy.x)), length(vec2f(gx.y, gy.y)));
  let reach = max(foot.x, foot.y);
  // The wall's own two ways in the world: along it, level, and up it.
  let px = dpdx(fragmentInputs.vFromEye);
  let py = dpdy(fragmentInputs.vFromEye);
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

  // The wall it is of, and what water has done here; a board and a slate have neither.
  var row = vec4u(0u);
  var x = vec2f(0.0);
  var wet = Wet(0.0, vec2f(0.0), 0.0, 0.0);
  if (!(timber || slate)) {
    row = wallRuns[u32(fragmentInputs.vWall + 0.5)];
    x = p - bitcast<vec2f>(row.xy);
    wet = wetted(row, x, foot.x);
  }
  let stained = mix(vec3f(1.0), ${v3(WET.dark)}, wet.stain) * mix(vec3f(1.0), ${v3(SOOT.dark)}, wet.soot);

  if (brick) {
    let eye = look * (1.0 - smoothstep(${f(R.brick.joint * 0.5)}, ${f(R.brick.joint * 1.5)}, reach));
    let cell = laid(p, halfBond(p.y, ${f(R.brick.unit[1])}), ${v2(R.brick.unit)});
    let face = faced(cell, foot, ${f(R.brick.joint)}, ${f(R.brick.arris)}, 0.0, ${f(R.brick.tilt)}, ${f(R.brick.shade)},
      ${f(R.brick.deep)}, ${f(R.brick.sunk)} + fallen(row, x - cell.at), ${f(R.brick.hole)}, eye, sun);
    out.n = normalize(n - along * face.slope.x - up * face.slope.y);
    out.tone = stained * face.tone * (1.0 - ${f(R.brick.recess)} * face.seam);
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

  let back = WALL_BACKS[backing];
  if (kind == ${SURFACE_KINDS.indexOf("stone")}u) {
    let face = built(p, back, row, x, foot, look * (1.0 - smoothstep(back.joint * 0.5, back.joint * 1.5, reach)), sun);
    out.n = normalize(n - along * face.slope.x - up * face.slope.y);
    out.tone = stained * face.tone * (1.0 - back.recess * face.seam);
    out.lit = face.lit;
    out.marks = 1.0 - face.seam;
    return out;
  }

  // --- a coat, over what it was laid on ---
  // Where it goes first: the arris at either end of a wall, the foot the rain splashes,
  // and some walls sooner than others.
  let corner = 1.0 - smoothstep(0.0, ${f(R.coat.cornerReach)}, min(x.x, bitcast<f32>(row.z) - x.x));
  let low = clamp(fragmentInputs.vBaked.z, 0.0, 1.0);
  let age = chipped(fragmentInputs.vPosW.xz / ${f(R.coat.ageMetres)}, 4.0).x - 0.5;
  let weak = back.gone + wet.weak + ${f(R.coat.corner)} * corner + ${f(R.coat.foot)} * low * low + ${f(R.coat.age)} * age;
  let fine = 1.0 - smoothstep(${f(R.coat.chip * 0.35)}, ${f(R.coat.chip)}, reach);
  let coat = coatLeft(p, weak, wet.pull, fine);
  out.tone = stained;
  // Metres to the broken edge, on the slope there.
  let d = coat.x / max(length(coat.yz), 0.2);
  let bare = clamp(0.5 - d / max(reach, 1e-5), 0.0, 1.0);
  if (bare <= 0.0) {
    // The coat's own lip, rounded where it broke, and the coat whole past it.
    let lip = (1.0 - step(${f(R.coat.lip)}, d)) * (1.0 - smoothstep(${f(R.coat.lip)}, ${f(R.coat.lip * 3)}, reach));
    let fall = coat.yz / max(length(coat.yz), 1e-4) * 0.8 * lip;
    out.n = normalize(n - along * fall.x - up * fall.y);
    if (backing == REBAR) {
      // Where a tie went through the form there is a hole, and the look goes down it: at the
      // places \`paintTiles\`' \`concrete\` draws one, which move with these.
      let line = floor((p.y - 0.06) / 1.2);
      let third = line - 3.0 * floor(line / 3.0);
      let x = (p.x - select(0.6, 1.5, third == 1.0)) / 1.8;
      let off = vec2f((x - floor(x + 0.5)) * 1.8, p.y - 0.66 - line * 1.2);
      let round = ${f(R.ties.wide / 2)};
      let within = clamp((round - length(off)) / max(reach, 1e-5) + 0.5, 0.0, 1.0) * (1.0 - smoothstep(round * 0.6, round * 1.6, reach));
      if (within > 0.0) {
        let down = off + look * ${f(R.ties.deep)};
        let side = clamp((length(down) - round) / max(reach, 1e-5) + 0.5, 0.0, 1.0);
        let shut = clamp((length(down + sun * ${f(R.ties.deep)}) - round) / max(reach, 1e-5) + 0.5, 0.0, 1.0);
        let slope = down / max(length(down), 1e-5) * 1.8 * side * within;
        out.n = normalize(n - along * slope.x - up * slope.y);
        out.lit = 1.0 - within * shut * (1.0 - side);
        out.tone = stained * (1.0 - 0.35 * within);
        out.marks = 1.0 - within;
      }
    }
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
    hit = coatLeft(p + travel * to, weak + dot(wet.pull, travel * to), wet.pull, fine);
    if (coatDeep(hit, back.thick) < to) {
      // Halved, always keeping the side that is in the coat.
      t = to;
      for (var j = 0; j < 4; j++) {
        let mid = 0.5 * (above + t);
        let there = coatLeft(p + travel * mid, weak + dot(wet.pull, travel * mid), wet.pull, fine);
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
      let toLight = sun * ((t - s) * back.thick);
      let there = coatLeft(q + toLight, weak + dot(wet.pull, travel * t + toLight), wet.pull, fine);
      over = max(over, (coatOver(there) + s * back.thick * ${f(R.coat.batter)}) / max(reach, 1e-5));
    }
    out.lit = 1.0 - bare * smoothstep(-0.5, 0.5, over);
  }
  if (deep < 0.98) {
    let side = hit.yz * ${f(1 / (EDGE_SLOPE * R.coat.batter))};
    out.n = normalize(n - (along * side.x + up * side.y) * bare);
    let own = select(back.core.w, 0.0, mud);
    out.bare = vec4f(back.core.rgb, own * bare);
    out.tone = stained * mix(1.0, ${f(R.coat.core)}, bare * (1.0 - own));
    out.marks = 1.0 - bare;
    return out;
  }
  let backEye = look * (1.0 - smoothstep(back.joint * 0.5, back.joint * 1.5, reach));
  let face = built(q, back, row, x + travel * t, foot, backEye, sun);
  // Close in under the edge it sees less of the sky.
  let under = smoothstep(-0.5, 0.5, (coatOver(hit) + back.thick * 1.3) / max(reach, 1e-5));
  out.n = normalize(n - (along * face.slope.x + up * face.slope.y) * bare);
  out.bare = vec4f(back.color, select(bare, 0.0, mud));
  out.tone = stained * mix(vec3f(1.0), select(vec3f(1.0), ${v3(R.tone)}, mud) * face.tone * (1.0 - back.recess * face.seam) * (1.0 - ${f(R.coat.cavity)} * under), bare);
  out.marks = 1.0 - bare;
  out.lit *= mix(1.0, face.lit, bare);
  if (backing == REBAR) {
    // The bars, met before what is behind them, and the shade they lay on it.
    let held = 1.0 - smoothstep(${f(R.bars.thick * 0.6)}, ${f(R.bars.thick * 1.6)}, reach);
    let r = ${f(R.bars.thick / 2)};
    let on = barred(q - eye * ${f(R.bars.proud)});
    let cover = clamp((r - abs(on)) / max(reach, 1e-5) + 0.5, vec2f(0.0), vec2f(1.0)) * held;
    let bar = max(cover.x, cover.y) * bare;
    let thrown = clamp((r - abs(barred(q + sun * ${f(R.bars.proud)}))) / max(reach, 1e-5) + 0.5, vec2f(0.0), vec2f(1.0)) * held;
    out.lit *= mix(1.0 - max(thrown.x, thrown.y) * bare, 1.0, bar);
    // Round, so one side of it has the light: the upright stands in front.
    let bend = select(vec2f(0.0, -on.y / r), vec2f(-on.x / r, 0.0), cover.x > 0.5) * 1.1;
    out.n = normalize(mix(out.n, normalize(n - along * bend.x - up * bend.y), bar));
    out.bare = vec4f(mix(back.color, ${rgb(R.bars.color)}, bar), bare);
    out.tone = mix(out.tone, vec3f(1.0), bar);
  }
  return out;
}
`;
