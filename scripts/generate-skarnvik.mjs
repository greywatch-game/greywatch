/**
 * generate-skarnvik.mjs — SEEDS Skarnvik, the arctic mining town: writes
 * `src/world/skarnvik/{layout,heights}.ts`.
 *
 * Run with `npm run skarnvik`, and owe `npm run collision -- skarnvik` after
 * it. Committed output; re-running it with the tree unchanged must produce the
 * same bytes. `--out <dir>` writes the two files there and nothing in `src/`
 * (how `npm run maps:check` re-runs it). `--probe` prints the floor and writes
 * nothing; `--refusals` lists every plot refused and why.
 *
 * ## The floor is two stepped profiles and a blend
 *
 * The mountain climbs +Z out of the fjord's ice. `MILL` is the hillside
 * the ore mill is built for: a 4 m rise beginning at the south edge of each of
 * its tiers and finished before its north edge, so the ground is never above a
 * floor inside the building and is level with it at every side door. The same
 * profile runs on past the mill's walls, so the streets up either flank climb
 * it too. `TOWN` is the rest of the town: wider terraces, with room on
 * each for a row of houses. The two are blended across `BLEND`.
 *
 * **A terrace is severed from the one above it by a WALL and joined to it by a
 * road's ramp or a flight of stairs.** The step under a wall is a bank in one
 * grid cell, far over `MAX_GRADE`, and `terraceWall` buries it; so the gradient
 * is held on the ROADS and under the mill's hillside, not everywhere.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { roadNetwork } from "../src/world/roadPaths.ts";
import { onRoad } from "../src/world/roads.ts";
import { FOOT } from "./lib/footprints.mjs";
import {
  FACES,
  leadKind,
  lineKind,
  makeClaim,
  makeEmit,
  makeFloorAt,
  makeFootOnRoad,
  makeGrade,
  makeMust,
  makeOverlaps,
  makePathRoad,
  makeRelief,
  makeScatter,
  makeWorldFoot,
  n2,
  printProbe,
  printRefusals,
  printTally,
  section,
  seeded,
  smooth,
  tally,
  vnoise,
} from "./lib/mapgen.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outAt = process.argv.findIndex((a) => a === "--out" || a.startsWith("--out="));
const outDir = outAt < 0 ? null : process.argv[outAt] === "--out" ? process.argv[outAt + 1] : process.argv[outAt].slice("--out=".length);
if (outAt >= 0 && (!outDir || outDir.startsWith("--"))) {
  console.error("--out needs a directory: --out <dir> or --out=<dir>");
  process.exit(1);
}
const out = outDir ? resolve(outDir) : join(root, "src", "world", "skarnvik");

// --- the extent --------------------------------------------------------------

const PLAY = 360;
const MARGIN = 120;
const CELL = 4;
const CELLS = PLAY / CELL;
const HALF = PLAY / 2;
/** `MAX_WALKABLE_GRADE` 0.4, less a tenth for margin. */
const MAX_GRADE = 0.36;
/** How far the floor may fall from a footprint's centre before the plot is refused. */
const FLAT = 0.5;

const { rand, pick } = seeded(0x534b4152);

// --- the floor ---------------------------------------------------------------

/** Height off a list of `[z, height]`, straight between them. */
function profile(points, z) {
  if (z <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [z1, h1] = points[i];
    const [z0, h0] = points[i - 1];
    if (z <= z1) return h0 + ((h1 - h0) * (z - z0)) / (z1 - z0);
  }
  return points[points.length - 1][1];
}

/** The rises of the mill's hillside: `[from z, to z, metres]`, every edge on a grid vertex. */
const MILL = [[-28, -16, 4], [-12, 0, 4], [12, 24, 4], [28, 40, 4], [64, 84, 6]];

/**
 * The town's rises. Each is a ramp from `z0` to `z1` where a road climbs it
 * and, along its `walls`, a step in one cell with a retaining wall over it:
 * `[x0, x1, stair]`, `stair` being where a flight goes up. The step ends where
 * the ramp does (or at `top`), so the terrace above is the same either way.
 */
const TOWN = [
  { z0: -32, z1: -12, h: 6, walls: [[-164, -122, -146], [-74, -54, -64], [54, 74, 64], [122, 164, 146]] },
  { z0: 12, z1: 32, h: 6, walls: [[-164, -128, -136], [-82, -54, -68], [54, 110, 82], [134, 164, 142]] },
  { z0: 60, z1: 76, h: 5, top: 68, walls: [[-164, -54, -84], [70, 110, 90], [134, 164, 150]] },
  { z0: 76, z1: 92, h: 5, top: 92, walls: [[-164, -54, -110], [70, 110, 84], [134, 164, 146]] },
];
/** The quay over the ice, which both hillsides share. */
const QUAY = { z0: -116, z1: -104, h: 3, walls: [[-36, 80, 0]] };
/** The ice's height; `skarnvik/environment.ts` bares what is under a little more than this. */
const ICE = -0.35;
/** Where the icebreaker lies, her bow to the east. `PAD_Z` and `DECK` in `kit/mining/icebreaker.ts` and `shipHull.ts` are her pad's. */
const SHIP = { x: -43, z: -141, pad: 27, deck: 6.4 };
/** The mine's shaft, on the top terrace. */
const SHAFT = { x: 90, z: 120 };
/** How far past a wall's end the step takes to ease back to the ramp. */
const EASE = 8;
/** Where the mill's hillside gives way to the town's, in metres off the centre line. */
const BLEND = [32, 52];

const ramp = (z, z0, z1) => Math.max(0, Math.min(1, (z - z0) / (z1 - z0)));
/** The height one rise has gained at a point. */
function rise(r, x, z) {
  let wall = 0;
  for (const [x0, x1] of r.walls) wall = Math.max(wall, 1 - smooth(Math.max(x0 - x, x - x1, 0) / EASE));
  const top = r.top ?? r.z1;
  return r.h * (ramp(z, r.z0, r.z1) * (1 - wall) + ramp(z, top - CELL, top) * wall);
}

function heightAt(x, z) {
  const t = smooth((Math.abs(x) - BLEND[0]) / (BLEND[1] - BLEND[0]));
  let mill = 0;
  for (const [z0, z1, h] of MILL) mill += h * ramp(z, z0, z1);
  let town = 0;
  for (const r of TOWN) town += rise(r, x, z);
  // What both share: the quay, the bank up to the town street, the mountain.
  const h = rise(QUAY, x, z) + 3 * ramp(z, -76, -64) + mill * (1 - t) + town * t + 9 * ramp(z, 152, 180);
  const drift = 0.5 * vnoise(x, z, 46, 21) + 0.25 * vnoise(x, z, 17, 22);
  // She broke the ice she is in: level and swept round her, which her hold and her gangway stand on.
  const swept = smooth(Math.max(Math.abs(x - SHIP.x) - 44, Math.abs(z - SHIP.z) - 16, 0) / 8);
  // The fjord is level ICE with snow drifted over part of it. The environment bares whatever
  // is down at that level (`EnvironmentSpec.snow`), so where the drifts are is decided here.
  const fjord = smooth((-114 - z) / 14);
  return h + smooth((z - 154) / 20) * drift + fjord * (ICE + swept * Math.max(0, 1.6 * (drift + 0.07)));
}

const vertex = (i, j) => Math.round(heightAt(-HALF + i * CELL, -HALF + j * CELL) * 100) / 100;
const floorAt = makeFloorAt(vertex, CELLS, CELL, HALF);
const grade = makeGrade(floorAt, 2);

if (process.argv.includes("--probe")) {
  printProbe({ half: HALF, step: 12, height: floorAt, grade });
  process.exit(0);
}

/** `ORE_MILL_TIERS` in `src/world/kit/mining/oreMill.ts`: south edge, north edge, floor. */
const TIERS = [[-44, -28, -7.8], [-28, -12, -3.8], [-12, 12, 0.2], [12, 28, 4.2], [28, 44, 8.2]];
const MILL_BASE = floorAt(0, 0);
for (const [z0, z1, floor] of TIERS) {
  for (let x = -18; x <= 18; x += 2) {
    for (let z = z0; z <= z1; z += 1) {
      const over = floorAt(x, z) - (MILL_BASE + floor);
      if (over > 0) throw new Error(`mill: the ground at (${x}, ${z}) is ${over.toFixed(2)} m over its tier's floor`);
    }
  }
}

// --- the roads ---------------------------------------------------------------

const placements = [];
const placed = [];
const scatter = [];
const roadDefs = [];
const emit = makeEmit(placements, placed);
const pathRoad = makePathRoad(roadDefs, emit, 8);
const { disc } = makeScatter(scatter);

section(placements, "The roads");
// The town street: home to home along the terrace below the mill's dock.
pathRoad([[-172, 0], [-122, 0], [-74, -48], [74, -48], [122, 0], [172, 0]], 6, "dirt");
// Down to the quay from both ends of it, and along it.
pathRoad([[-60, -48], [-60, -90], [146, -90]], 5, "dirt");
pathRoad([[60, -48], [60, -90]], 5, "dirt");
// Up either flank of the mill, and across above it.
pathRoad([[-26, -48], [-26, 54], [26, 54], [26, -48]], 5, "dirt");
// Down the ore yard from the dock to the quay.
pathRoad([[0, -48], [0, -90]], 6, "dirt");
// To the church, and on into the mine road.
pathRoad([[-122, 0], [-122, 18], [-92, 36], [-26, 36]], 5, "dirt");
// Up to the mine's yard from the mill, and from the east home.
pathRoad([[26, 54], [58, 54], [58, 104], [122, 104], [122, 0]], 5, "dirt");

// The lane between the two east rows, which is also the east side's way across to the mill.
pathRoad([[122, 45], [66, 45], [58, 54]], 4, "dirt");

const ROADS = roadNetwork(roadDefs).footprint;
const onRoadAt = (x, z, pad = 0) => onRoad(ROADS, x, z, pad);

// --- the claims ----------------------------------------------------------------

const claimed = [];
const refused = [];
const overlaps = makeOverlaps(claimed);
const claim = makeClaim(claimed);
const worldFoot = makeWorldFoot(FOOT);
const relief = makeRelief(floorAt);
const footOnRoad = makeFootOnRoad(onRoadAt);

function place(kind, x, z, turn, params, opts = {}) {
  const r = worldFoot(kind, x, z, turn, params);
  const no = (why) => {
    refused.push(`${kind} at (${n2(x)}, ${n2(z)}): ${why}`);
    return false;
  };
  if (Math.max(-r.x0, r.x1, -r.z0, r.z1) > HALF - 4) return no("off the map");
  const hit = overlaps(r, opts.pad ?? 1);
  if (hit) return no(`on ${hit.note}`);
  if (footOnRoad(r)) return no("on a road");
  const fall = relief(r);
  if (fall > (opts.flat ?? FLAT)) return no(`the ground falls ${fall.toFixed(2)} m`);
  claim(r, "solid", `${kind} at (${n2(x)}, ${n2(z)})`);
  emit(kind, x, z, turn, params, opts.y);
  return true;
}
const must = makeMust(place, refused);

// --- the flags -------------------------------------------------------------------

/**
 * One low and one high a side, and the mill between them. How far A lies out
 * from the middle is the balance: 30 m further, and the west kept it unfought and won six
 * bot rounds in ten. The ring is a
 * column (`ConquestSystem.pointAt`), so C's is kept to its hall and the
 * gallery over it: 12 m is the hall's half depth. E's stops short of the
 * shed behind it, and of the way under the wharf.
 */
const FLAGS = [
  { id: "A", name: "The Ship", x: SHIP.x - SHIP.pad, z: SHIP.z, r: 8, spawn: [-50, -118] },
  { id: "B", name: "The Church", x: -106, z: 48, r: 14, spawn: [-76, 54] },
  { id: "C", name: "The Mill", x: 0, z: 0, r: 12, spawn: [0, 62] },
  { id: "D", name: "The Mine", x: 79, z: 110, r: 14, spawn: [108, 97] },
  { id: "E", name: "The Quay", x: 116, z: -98, r: 12, spawn: [98, -80] },
];
const HOMES = [
  { team: 0, x: -162, z: 0, yaw: "Math.PI / 2" },
  { team: 1, x: 162, z: 0, yaw: "-Math.PI / 2" },
];

/**
 * A side's one vehicle, on the shoulder of its home road and headed down it: past the
 * sheds, so what deploys walks by it, and clear of the ground they deploy on.
 */
const PADS = HOMES.map((h) => ({ team: h.team, x: Math.sign(h.x) * 137, z: -6.4, yaw: h.yaw }));

// The mill first: it is what everything else is fitted round.
section(placements, "The mill");
must("oreMill", 0, 0, FACES.south, undefined, { flat: 99 });

const box = (x, z, r) => ({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
for (const f of FLAGS) {
  if (f.id === "B" || f.id === "E") claim(box(f.x, f.z, 4), "low", `${f.name}'s flag`);
  claim(box(f.spawn[0], f.spawn[1], 2.5), "low", `${f.name}'s spawn`);
}
for (const h of HOMES) claim(box(h.x, h.z, 9), "low", "a home yard");
for (const p of PADS) {
  claim(box(p.x, p.z, 4.2), "low", "a snow truck's pad");
  const fall = relief(box(p.x, p.z, 2.7));
  if (fall > 0.1) throw new Error(`a snow truck's pad at (${p.x}, ${p.z}) falls ${fall.toFixed(2)} m`);
}

section(placements, "The terraces: their walls, and a flight up each length of them");
const STAIR_W = 2.6;
for (const rise of [QUAY, ...TOWN]) {
  const face = (rise.top ?? rise.z1) - CELL - 0.6;
  const run = rise.h / 0.35;
  // Both are measured down from the terrace they meet, not up from the ground
  // at their feet, which on the ice is not level.
  const lift = (x, z) => {
    const y = Number((floorAt(x, face + CELL + 1) - rise.h - floorAt(x, z)).toFixed(2));
    return Math.abs(y) > 0.02 ? y : undefined;
  };
  for (const [x0, x1, stair] of rise.walls) {
    const gap = STAIR_W / 2 + 0.3;
    // The flight first: its foot needs the ground, and the wall is cut round it.
    must("stairs", stair, face - run / 2, FACES.south, { height: rise.h, width: STAIR_W }, { flat: 99, y: lift(stair, face - run / 2) });
    const wall = (a, b, params) =>
      must("terraceWall", (a + b) / 2, face, FACES.south, { length: b - a, height: rise.h, ...params }, { flat: 99, pad: -0.4, y: lift((a + b) / 2, face) });
    wall(stair - gap, stair + gap, { railSide: "none" });
    for (const [a, b] of [[x0, stair - gap], [stair + gap, x1]]) {
      const n = Math.ceil((b - a) / 24);
      for (let k = 0; k < n; k++) wall(a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n);
    }
  }
}

section(placements, "The ore yard, open from the dock to the quay so the mill is seen from the ice");
for (const [x, z] of [[-9, -58], [10, -64], [-11, -73], [9, -80]]) must("crates", x, z, FACES.south, undefined, { flat: 1.2 });
must("woodpile", 13, -55, FACES.south, { length: 5 });
must("woodpile", -10, -83, FACES.south, { length: 5 });

section(placements, "A — the icebreaker, beset in the ice");
must("icebreaker", SHIP.x, SHIP.z, FACES.east, undefined, { flat: 99 });
// A train of sledges stood off her gangway, and what came for them: the cover on the ice.
must("snowcat", -40, -123.5, FACES.east);
must("sledge", -48.6, -123.8, FACES.east);
must("sledge", -55, -123.4, FACES.east);
must("sledge", -76, -124, FACES.south);
must("snowcat", 6, -128, FACES.west);
must("sledge", -13, -121, FACES.south);
must("sledge", -52, -167, FACES.west);
must("crates", -66, -164, FACES.south);
must("woodpile", -28, -168, FACES.south, { length: 5 });

section(placements, "B — the church and its square");
// Its door on the square, and its nave along the terrace rather than up the hill.
must("mineChurch", -132, 48, FACES.east, undefined, { flat: 1 });
must("churchBell", -116, 57, FACES.south);
must("crates", -114, 41, FACES.south);
must("crates", -96, 45, FACES.west);

section(placements, "D — the mine's yard");
must("mineHead", SHAFT.x, SHAFT.z, FACES.south);
must("windingHouse", SHAFT.x, SHAFT.z + 23.1, FACES.south);
// The ropeway from the station by the shaft to the mill's top roof, a trestle to every third.
{
  const from = [SHAFT.x - 25.6, SHAFT.z - 4.2];
  const line = [from, [51, 94], [35, 67], [15, 37]].map(([x, z]) => [Number((x - from[0]).toFixed(1)), Number((z - from[1]).toFixed(1))]);
  for (const [x, z] of line.slice(1, -1)) claim(box(from[0] + x, from[1] + z, 2.4), "solid", "the tramway's trestle");
  // `ORE_MILL_TIERS.bins.roof`, and the height of the frame it stands in for over that.
  emit("tramway", ...from, FACES.south, { path: line, height: Number((MILL_BASE + 13.5 + 4 - floorAt(...from)).toFixed(2)) });
}
must("woodpile", 104, 118, FACES.west, { length: 5 });
must("crates", 104, 126, FACES.south);
must("crates", 66, 138, FACES.west);

section(placements, "E — the quay");
// The wharf's back edge is where the shore stops being level, and its deck is level with that.
{
  const z = QUAY.z1 - 9.5;
  must("wharf", 116, z, FACES.south, undefined, { flat: 99, pad: 0.4, y: Number((floorAt(116, QUAY.z1 + 1) - floorAt(116, z)).toFixed(2)) });
}
// Behind it, the shed, out of the flag's ring but for its doors; and the oil, off at the end.
must("quayShed", 117, -80.6, FACES.west);
must("fuelTanks", 151, -98, FACES.south);
must("crates", 105, -97, FACES.south);
must("woodpile", 128, -97, FACES.west, { length: 5 });

section(placements, "The homes");
for (const s of [-1, 1]) {
  for (const z of [-8, 8]) must("shed", s * 148, z, s < 0 ? FACES.east : FACES.west);
  must("crates", s * 150, 14, FACES.south);
}

// --- the town ----------------------------------------------------------------------

section(placements, "The houses, a row to a terrace");
// The barracks first, the size of three houses each: one low and one high a side, their long
// walls along the terrace, so a floor of windows looks down the hill over the street below.
for (const [x, z] of [[-102, 4], [102, 4], [-94, 79], [101, 78]]) must("barrack", x, z, FACES.east, undefined, { flat: 0.6 });
/** Plots along a line of constant z, each house facing `turn`; the checks thin them. */
function row(x0, x1, z, turn, kind = "minerHouse") {
  for (let x = x0; x <= x1; x += 11.2) {
    const params = kind === "netLoft" ? { width: 6.5, depth: pick([6, 6.5]) } : { width: pick([6.5, 7]), depth: 6 };
    place(kind, Number((x + rand(-0.6, 0.6)).toFixed(1)), z, turn, params);
  }
}
row(-68, -22, -57, FACES.north);
row(27, 54, -57, FACES.north);
row(-68, -40, -39, FACES.south);
row(40, 68, -39, FACES.south);
row(-52, -22, -82.5, FACES.south, "netLoft");
row(24, 50, -82.5, FACES.south, "netLoft");
row(-112, -62, 4, FACES.south);
row(64, 112, 4, FACES.south);
row(-60, -36, 45, FACES.south);
// Two rows on a lane between them: the south one would open onto its parapet.
row(66, 112, 37.35, FACES.north);
row(66, 112, 53.2, FACES.south);
row(-160, -62, 79, FACES.south);
row(70, 108, 77, FACES.south);
// The top row, in three lengths so it is a street up there and not a rank.
row(-120, -66, 101.6, FACES.south);
row(-48, -14, 104, FACES.south);
row(6, 42, 101.6, FACES.south);

section(placements, "Cover on the ice");
for (let k = 0; k < 14; k++) {
  place("crates", Number(rand(-60, 160).toFixed(1)), Number(rand(-168, -122).toFixed(1)), pick([0, 1, 2, 3]), undefined, { pad: 7, flat: 0.8 });
}

// --- what is sown ---------------------------------------------------------------------

const clear = (x, z, r) => !overlaps(box(x, z, r), 0.5) && !footOnRoad(box(x, z, r));
// Pressure ridges in the ice.
for (let k = 0; k < 70; k++) {
  const x = Number(rand(-164, 164).toFixed(1));
  const z = Number(rand(-170, -121).toFixed(1));
  place("iceRidge", x, z, pick([0, 0, 1, 2, 2, 3]), { length: pick([5, 6.5, 8, 9.5]) }, { pad: 4, flat: 0.7 });
}
// Spruce, thin in the town and thick on the mountain.
for (let k = 0; k < 170; k++) {
  const x = rand(-170, 170);
  const z = rand(-60, 172);
  if (z < 128 && Math.abs(x) < 126 && k % 4) continue;
  if (clear(x, z, 4)) disc("pine", x, z, 4, 2, ", blocking: true");
}

// --- the checks on the finished floor -------------------------------------------------

const rows = [];
let worst = 0;
let worstAt = "";
let lo = Infinity;
let hi = -Infinity;
for (let j = 0; j <= CELLS; j++) {
  const line = [];
  for (let i = 0; i <= CELLS; i++) {
    const h = vertex(i, j);
    line.push(n2(h));
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
    for (const [di, dj] of [[1, 0], [0, 1]]) {
      if (i + di > CELLS || j + dj > CELLS) continue;
      const g = Math.abs(vertex(i + di, j + dj) - h) / CELL;
      const [vx, vz] = [-HALF + i * CELL, -HALF + j * CELL];
      if (g > worst && ((Math.abs(vx) <= 28 && vz >= -76) || onRoadAt(vx, vz, 0) || onRoadAt(vx + di * CELL, vz + dj * CELL, 0))) {
        worst = g;
        worstAt = `(${-HALF + i * CELL}, ${-HALF + j * CELL})`;
      }
    }
  }
  rows.push("    " + line.join(",") + ",");
}
if (worst > MAX_GRADE) throw new Error(`terrain: a road or the mill's hillside at a gradient of ${worst.toFixed(3)} at ${worstAt}, against ${MAX_GRADE}`);

const at = (x, z) => `new Vector3(${n2(x)}, ${n2(floorAt(x, z))}, ${n2(z)})`;
const points = FLAGS.map((f) => {
  const pos =
    f.id === "C" ? `new Vector3(0, ${n2(MILL_BASE + 0.2)}, 0)` : f.id === "A" ? `new Vector3(${n2(f.x)}, ${n2(floorAt(SHIP.x, SHIP.z) + SHIP.deck)}, ${n2(f.z)})` : at(f.x, f.z);
  return `  { id: "${f.id}", name: "${f.name}", pos: ${pos}, radius: ${f.r} },`;
});
const spawns = [];
for (const h of HOMES) {
  for (const dz of [-5, 0, 5]) spawns.push(`  { team: ${h.team}, pos: ${at(h.x, h.z + dz)}, yaw: ${h.yaw} },`);
}
for (const f of FLAGS) {
  const yaw = Math.atan2(f.x - f.spawn[0], f.z - f.spawn[1]);
  spawns.push(`  { team: null, controlPoint: "${f.id}", pos: ${at(...f.spawn)}, yaw: ${n2(yaw)} },`);
}

const vehicles = PADS.map((p) => `  { team: ${p.team}, pos: ${at(p.x, p.z)}, yaw: ${p.yaw}, kind: "snowTruck" },`);

// --- emit ------------------------------------------------------------------------------

mkdirSync(out, { recursive: true });
writeFileSync(
  join(out, "heights.ts"),
  `/**
 * skarnvik/heights.ts — GENERATED by \`scripts/generate-skarnvik.mjs\`
 * (\`npm run skarnvik\`), its only author: \`npm run maps:check\` fails the
 * build on a byte it did not write. The mountainside, one height per grid
 * vertex, row-major from the -X/-Z corner. A lazy \`import()\`
 * (\`MapDef.heights\`). \`size * cell\` must equal \`MapLayout.size\`.
 */
import type { Heightfield } from "../layout";

export const SkarnvikHeights: Heightfield = {
  size: ${CELLS},
  cell: ${CELL},
  // Row-major, +Z per row.
  heights: [
${rows.join("\n")}
  ],
};

export default SkarnvikHeights;
`,
);
writeFileSync(
  join(out, "layout.ts"),
  `/**
 * skarnvik/layout.ts — THE MAP, as data: placements, scatter, control points
 * and spawns. The floor is heights.ts.
 *
 * **GENERATED by \`scripts/generate-skarnvik.mjs\`, its only author** (\`npm
 * run skarnvik\`): \`npm run maps:check\` fails the build on a byte it did not
 * write.
 */
import { Vector3 } from "../../math";
import type { ControlPointDef, MapLayout, Placement, ScatterSpec, SpawnPointDef, VehicleSpawnDef } from "../layout";

/**
 * SKARNVIK — a mining town on an arctic mountainside at night. ${PLAY} m of
 * play, origin in the mill's hall, +Z uphill.
 *
 * \`\`\`
 *   +---------------------------------------------+  z 180, +37
 *   |  the mountain            [D] THE MINE +28   |
 *   |                                             |
 *   |  [B] THE CHURCH +18    bins                 |
 *   | x T0       [C] THE MILL, dock to bins    T1 x  +12
 *   |        ------- town street +6 -------       |
 *   |                          [E] THE QUAY +3    |
 *   |  [A] THE SHIP            the fjord's ice    |
 *   +---------------------------------------------+  z -180, 0
 * \`\`\`
 *
 * Both homes stand on the one terrace, so neither side climbs further than the
 * other, and each has one flag below it and one above. The mine's
 * tramway runs down to the mill's top roof, the line from one flag to the
 * next. Each side has a snow truck, by its home road. Terraces are walled, and climbed by the roads
 * and the stairs.
 */
const placements: Placement[] = [
${placements.join("\n")}
];

const scatter: ScatterSpec[] = [
${scatter.join("\n")}
];

const controlPoints: ControlPointDef[] = [
${points.join("\n")}
];

const spawns: SpawnPointDef[] = [
${spawns.join("\n")}
];

const vehicles: VehicleSpawnDef[] = [
${vehicles.join("\n")}
];

export const SkarnvikLayout: MapLayout = {
  placements,
  scatter,
  controlPoints,
  spawns,
  vehicles,
  size: ${PLAY},
  /** The mill's worst column: the ground, a floor, a flight or the gallery, and a roof, with one over. */
  surfaces: 5,
  blockSize: 120,
  borderland: { margin: ${MARGIN}, roll: 1.5, ease: 40 },
  /** Mountains, open to the south where the fjord runs out. */
  ridge: {
    form: "downs",
    slope: 0.22,
    slopeVariance: 0.04,
    mouth: [{ x: 0, z: -${HALF + MARGIN}, width: 420, ease: 90 }],
    rolling: { relief: 0.4, summits: 9, knolls: 0.2, woods: 0.25 },
    seed: 0x534b4153,
  },
  seed: 0x534b4152,
};
`,
);
printTally(tally(placements, lineKind), refused, leadKind);
if (process.argv.includes("--refusals")) printRefusals(refused);
console.log(`skarnvik: ${placed.length} placements, ${scatter.length} scatter regions, ground ${lo}..${hi} m, steepest ${worst.toFixed(3)} at ${worstAt}`);
