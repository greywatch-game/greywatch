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
 * The mountain climbs +Z out of the fjord's ice. `millGround` is the hillside
 * the ore mill is built for: a 4 m rise beginning at the south edge of each of
 * its tiers and finished before its north edge, so the ground is never above a
 * floor inside the building and is level with it at every side door. The same
 * profile runs on past the mill's walls, so the streets up either flank climb
 * it too. `townGround` is the rest of the town: wider terraces, with room on
 * each for a row of houses. The two are blended across `BLEND`.
 *
 * Nothing is steeper than `MAX_GRADE`, so a body can walk every bank. That is
 * the rough's choice and not the design's: walls that sever a terrace from the
 * one above it come with the town.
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

/** The ice, and the quay's terrace over it: both profiles share them. */
const SHORE = [[-116, 0], [-104, 3], [-76, 3], [-64, 6]];
/** The mine's yard and the mountain behind it, which both share too. */
const MOUNTAIN = [[84, 28], [148, 28], [180, 38]];
/**
 * The mill's hillside. Every breakpoint is on a grid vertex (a multiple of
 * `CELL`), or the written floor would cut the corner and stand over a tier's.
 */
const MILL = [
  ...SHORE,
  [-28, 6], [-16, 10],
  [-12, 10], [0, 14],
  [12, 14], [24, 18],
  [28, 18], [40, 22],
  [64, 22],
  ...MOUNTAIN,
];
const TOWN = [...SHORE, [-32, 6], [-12, 12], [14, 12], [32, 18], [60, 18], ...MOUNTAIN.map(([z, h]) => (z === 84 ? [90, h] : [z, h]))];
/** Where the mill's hillside gives way to the town's, in metres off the centre line. */
const BLEND = [36, 60];

function heightAt(x, z) {
  const t = smooth((Math.abs(x) - BLEND[0]) / (BLEND[1] - BLEND[0]));
  const h = profile(MILL, z) * (1 - t) + profile(TOWN, z) * t;
  // Drift: only where nothing is built on it, on the ice and on the mountain.
  const wild = Math.max(smooth((-112 - z) / 20), smooth((z - 150) / 20));
  return h + wild * (0.5 * vnoise(x, z, 46, 21) + 0.25 * vnoise(x, z, 17, 22));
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
pathRoad([[-60, -48], [-60, -90], [128, -90]], 5, "dirt");
pathRoad([[60, -48], [60, -90]], 5, "dirt");
// Up either flank of the mill, and across above it.
pathRoad([[-26, -48], [-26, 54], [26, 54], [26, -48]], 5, "dirt");
// To the church, and on into the mine road.
pathRoad([[-122, 0], [-122, 18], [-92, 36], [-26, 36]], 5, "dirt");
// Up to the mine's yard from the mill, and from the east home.
pathRoad([[26, 54], [58, 54], [58, 104], [122, 104], [122, 0]], 5, "dirt");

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
 * One low and one high a side, and the mill between them. The ring is a
 * column (`ConquestSystem.pointAt`), so C's is kept to its hall and the
 * gallery over it: 12 m is the hall's half depth.
 */
const FLAGS = [
  { id: "A", name: "The Ship", x: -100, z: -134, r: 14, spawn: [-78, -112] },
  { id: "B", name: "The Church", x: -92, z: 48, r: 14, spawn: [-74, 54] },
  { id: "C", name: "The Mill", x: 0, z: 0, r: 12, spawn: [0, 62] },
  { id: "D", name: "The Mine", x: 92, z: 118, r: 15, spawn: [112, 96] },
  { id: "E", name: "The Quay", x: 98, z: -98, r: 14, spawn: [80, -80] },
];
const HOMES = [
  { team: 0, x: -162, z: 0, yaw: "Math.PI / 2" },
  { team: 1, x: 162, z: 0, yaw: "-Math.PI / 2" },
];

// The mill first: it is what everything else is fitted round.
section(placements, "The mill");
must("oreMill", 0, 0, FACES.south, undefined, { flat: 99 });

const box = (x, z, r) => ({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
for (const f of FLAGS) {
  if (f.id !== "C") claim(box(f.x, f.z, 4), "low", `${f.name}'s flag`);
  claim(box(f.spawn[0], f.spawn[1], 2.5), "low", `${f.name}'s spawn`);
}
for (const h of HOMES) claim(box(h.x, h.z, 9), "low", "a home yard");

section(placements, "A — the ship, beset in the ice");
must("careenedHull", -108, -134, FACES.south, { length: 15 }, { flat: 1 });
must("crates", -93, -129, FACES.south);
must("crates", -94, -141, FACES.west);
must("woodpile", -101, -124, FACES.south, { length: 5 });
must("careenedHull", -84, -146, FACES.west, { length: 11 }, { flat: 1 });

section(placements, "B — the church and its square");
// Its door on the square, and its nave along the terrace rather than up the hill.
must("chapel", -120, 52, FACES.east, undefined, { flat: 1 });
must("well", -84, 56, FACES.south);
must("crates", -100, 41, FACES.south);
must("crates", -82, 45, FACES.west);

section(placements, "D — the mine's yard");
must("silo", 78, 122, FACES.south, undefined, { flat: 1 });
// Its loading front is local +Z, so this turns it to the yard.
must("depot", 100, 137, FACES.north, { width: 24, depth: 16 });
must("shed", 106, 112, FACES.west);
must("crates", 84, 110, FACES.south);
must("woodpile", 92, 109, FACES.south, { length: 5 });
must("crates", 104, 120, FACES.west);

section(placements, "E — the quay");
must("crane", 112, -99.8, FACES.south, undefined, { flat: 1 });
must("netLoft", 90, -80, FACES.south);
must("netLoft", 106, -80, FACES.south);
must("crates", 88, -98, FACES.south);
must("crates", 98, -92.0 - 14, FACES.west, undefined, { flat: 1.2 });

section(placements, "The homes");
for (const s of [-1, 1]) {
  for (const z of [-8, 8]) must("shed", s * 148, z, s < 0 ? FACES.east : FACES.west);
  must("crates", s * 144, 13, FACES.south);
}

// --- the town ----------------------------------------------------------------------

section(placements, "The houses, a row to a terrace");
/** Plots along a line of constant z, each house facing `turn`; the checks thin them. */
function row(x0, x1, z, turn) {
  for (let x = x0; x <= x1; x += 10.5) {
    const params = { width: 6.5, depth: pick([6, 6.5]) };
    place(pick(["townhouse", "cottage", "netLoft"]), Number((x + rand(-0.6, 0.6)).toFixed(1)), z, turn, params);
  }
}
row(-68, 68, -56.5, FACES.north);
row(-68, -40, -39, FACES.south);
row(40, 68, -39, FACES.south);
row(-50, 88, -82.5, FACES.south);
row(-112, -62, 4, FACES.south);
row(64, 112, 4, FACES.south);
row(-62, -36, 43, FACES.south);
row(66, 112, 38, FACES.south);
row(66, 112, 52, FACES.north);
row(-60, 40, 96, FACES.south);

section(placements, "Walls along the terraces' lips, where the look downhill is longest");
for (const [z, spans] of [
  [-13, [[-106, -40], [40, 106]]],
  [33, [[66, 114]]],
  [91.5, [[-50, 50], [68, 88]]],
]) {
  for (const [a, b] of spans) {
    for (let x = a + 5; x <= b - 4; x += 14) place("stoneWall", x, z, FACES.south, { length: 8 }, { flat: 0.6, pad: 0.4 });
  }
}

section(placements, "Cover on the ice");
for (let k = 0; k < 14; k++) {
  place("crates", Number(rand(-60, 160).toFixed(1)), Number(rand(-168, -122).toFixed(1)), pick([0, 1, 2, 3]), undefined, { pad: 7, flat: 0.8 });
}

// --- what is sown ---------------------------------------------------------------------

const clear = (x, z, r) => !overlaps(box(x, z, r), 0.5) && !footOnRoad(box(x, z, r));
// Pressure ridges in the ice.
for (let k = 0; k < 40; k++) {
  const x = rand(-164, 164);
  const z = rand(-170, -120);
  if (clear(x, z, 4)) disc("boulder", x, z, 4, 2, ", blocking: true");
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
      if (g > worst) {
        worst = g;
        worstAt = `(${-HALF + i * CELL}, ${-HALF + j * CELL})`;
      }
    }
  }
  rows.push("    " + line.join(",") + ",");
}
if (worst > MAX_GRADE) throw new Error(`terrain: a gradient of ${worst.toFixed(3)} at ${worstAt}, against ${MAX_GRADE}`);

const at = (x, z) => `new Vector3(${n2(x)}, ${n2(floorAt(x, z))}, ${n2(z)})`;
const points = FLAGS.map((f) => {
  const pos = f.id === "C" ? `new Vector3(0, ${n2(MILL_BASE + 0.2)}, 0)` : at(f.x, f.z);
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
import type { ControlPointDef, MapLayout, Placement, ScatterSpec, SpawnPointDef } from "../layout";

/**
 * SKARNVIK — a mining town on an arctic mountainside at night. ${PLAY} m of
 * play, origin in the mill's hall, +Z uphill.
 *
 * \`\`\`
 *   +---------------------------------------------+  z 180, +38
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
 * other, and each has one flag below it and one above. **A ROUGH**: the
 * buildings are other maps' standing in, there are no vehicles, and every bank
 * can be walked.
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

export const SkarnvikLayout: MapLayout = {
  placements,
  scatter,
  controlPoints,
  spawns,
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
