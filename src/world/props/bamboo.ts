/**
 * props/bamboo.ts — A stand of bamboo: buildBamboo, and the shared draws it
 * takes (`bambooSharedDraws`). Part of the scatter set: follows the contract in
 * `./index.ts`.
 * Invariants: takes from the shared stream exactly what `bambooSharedDraws`
 * does; the whole plant is on the rigged `bough` layer, so nothing here may
 * ever be given a collider (`world/sway.ts`).
 */
import { GeometryBuffer } from "../../geometry/buffer";
import { Matrix } from "../../math";
import { CONFIG } from "../../config";
import type { CelMaterialFactory } from "../../shaders/CelShader";
import { Part } from "../parts";
import { mulberry32 } from "../rng";
import { boughRig, frondBend, rigPhase } from "../sway";
import { type Cast, crownPart, PLAIN, rigVerts } from "./crown";
import {
  loftData,
  newSheet,
  prismData,
  type Ring,
  type Sheet,
  sheetVert,
  tri,
  type V3,
  v3add,
  v3cross,
  v3dist,
  v3lerp,
  v3unit,
} from "./geometry";

// Kurenai's one cool green, set against the maples it stands among, and two
// tones of culm because a stand is never all of one year's growth.
const CULM = "#71803e";
/** A culm in its last years, gone yellow — and every twig, stump and cut end. */
const CULM_OLD = "#8f8b4c";
/** The pale bloom under a node, which is what draws a culm as JOINTED. */
const NODE = "#acad7b";
/** A shoot's sheaths, dark and a shade off each other so the laps read. */
const SHOOT = "#5e4836";
const SHOOT_LIT = "#74593f";
/** The papery sheath a young culm has not dropped. */
const HUSK = "#a08a5e";
/** Inside a cut culm. */
const HOLLOW = "#2f2b1f";
const LEAF = "#52702e";
const LEAF_LIT = "#84a046";

const TURN = Math.PI * 2;
/** How far under its foot a culm runs, so a slope cannot lift one out of the ground. */
const SUNK = 0.45;

/**
 * Takes a stand's share of the shared scatter stream — a count that varies with
 * its first number — and returns the seed of the stand's own stream. The region draws the prop's yaw and the next one's spot straight
 * after, so a draw more or fewer moves every prop behind it. `sharedDraws.ts`
 * replays a placement by calling this.
 */
export function bambooSharedDraws(rng: () => number): number {
  const first = rng();
  const culms = 8 + Math.floor(first * 4);
  // Sixteen a culm, and a seventeenth for every one after the first.
  for (let i = 0; i < culms * 17 - 1; i++) rng();
  return Math.floor(first * 4294967296);
}

/** One culm: where it stands, how it runs, and where its nodes are along it. */
interface Culm {
  foot: V3;
  /** Its length along itself, metres. */
  length: number;
  young: boolean;
  /** The stand's beat it sways on (`world/sway.ts`). */
  phase: number;
  /** The nodes' distances up it, foot first. */
  nodes: number[];
  /** The point `s` metres up it, and its radius there. */
  at(s: number): V3;
  girth(s: number): number;
}

/**
 * A stand of timber bamboo (madake): eight to eleven jointed culms out of one
 * patch of ground, the outer ones leaning out, every one running up straight
 * and nodding over at its tip — bare to head height and twice it, then branched
 * at every node with twigs of narrow hanging leaf. At the foot, the next year's
 * shoots and the stumps of what has been cut.
 *
 * What makes it read as BAMBOO, in a look with one value a face and a line only
 * where depth steps:
 *
 * - **The culm is JOINTED**: a ridge at every node, proud enough for the ink to
 *   find, over a pale collar, at spacings that are short at the foot, a forearm
 *   long at eye height and close again at the tip. Evenly spaced they are
 *   the bands on a pipe.
 * - **A leaf is a narrow BLADE, and blades sit ALTERNATELY along the end of a
 *   twig** (`spray`), hanging. Fanned out of one point they are a hand, which
 *   is the maple's.
 * - **It branches in PAIRS, one long and one short, to alternate sides** up
 *   the culm, so its leaf is a plume about the culm and not a crown on a pole.
 *
 * The leaf is drawn as the ash's and the maple's is (`crown.ts`,
 * `buildAshTree` for the argument): each spray one tone lit off the plume and
 * not off its own facets (`CelMaterialFactory.getLeaf`), light over a branch and
 * dark under it, casting nothing itself, with a closed shape in each branch's
 * leaf that casts for it and is in no picture (`pod`).
 *
 * **The whole culm SWAYS, from the ground**, which no other tree here can:
 * their boles carry a collider and may not move. Every vertex is rigged on the
 * `bough` layer by how far it is from its own culm's foot, so a culm and all it
 * carries bend as one rod, each on a beat of its own, and every spray rustles
 * whole on its twig.
 *
 * NON-BLOCKING, the bramble's rule and for the fern's reason: a culm is
 * a hand's breadth thick and a stand is mostly air at head height, so a box round
 * one would stop rounds through a metre of daylight. No leaf hangs under 2.75 m at
 * scale 1, clear of the 1.7 m hit sphere at the 0.8 Greyfen sows it at, and the
 * top is under 10.5 m (`PROP_BODIES.bamboo.visualTop`, frozen).
 *
 * `detail` is the foliage setting (`CONFIG.graphics.foliage`): fewer, bigger
 * sprays on the same branches of the same culms, and under `PLAIN` a plainer
 * culm. Everything structural is a stream of the stand's own and the leaf a
 * stream per culm.
 */
export function buildBamboo(
  mats: CelMaterialFactory,
  rng: () => number,
  _sub: () => number = rng,
  detail = 1,
): Part {
  const seed = bambooSharedDraws(rng);
  const own = mulberry32(seed ^ 0x7ba3b005);
  const plain = detail < PLAIN;
  const culms = standOf(own);

  const green: GeometryBuffer[] = [];
  const old: GeometryBuffer[] = [];
  const nodes: GeometryBuffer[] = [];
  const twigs: GeometryBuffer[] = [];
  const husks: GeometryBuffer[] = [];
  const pods: GeometryBuffer[] = [];
  const lit = newSheet();
  const shade = newSheet();
  // No branch leaves a culm under this.
  const LOWEST = 3.5;
  const TOP = 10;
  // How far up a culm the sway is whole: a tall one's own length.
  const SPAN = 9.6;

  culms.forEach((c, ci) => {
    const rnd = mulberry32((seed ^ 0x51f0a3d7) + ci * 6151);
    const rigAt = (p: V3, tilt = 0, leaf = 0): [number, number] =>
      boughRig(frondBend(v3dist(p, c.foot) / SPAN), c.phase, tilt, leaf);
    const rigged = (data: GeometryBuffer): GeometryBuffer => rigVerts(data, (p) => rigAt(p));
    const ring = (s: number, k = 1): Ring => {
      const [x, y, z] = c.at(s);
      return { x, y, z, r: c.girth(s) * k };
    };
    const sides = plain ? 5 : 6;
    const end = c.nodes[c.nodes.length - 1];

    const joints = plain ? c.nodes.filter((_, i) => i % 2 === 0) : c.nodes;
    (rnd() < 0.3 ? old : green).push(
      rigged(loftData([-SUNK, ...joints.filter((s) => s < end), end + 0.03].map((s) => ring(s)), sides)),
    );
    // A collar at each node, as far up as one can be told from the leaf.
    for (const s of c.nodes) {
      if (s > c.length * (plain ? 0.4 : 0.62) || c.girth(s) < 0.02) break;
      nodes.push(rigged(loftData([ring(s - 0.024, 1.01), ring(s, 1.12), ring(s + 0.01, 1)], sides)));
    }
    if (c.young) {
      let round = rnd() * TURN;
      for (const s of c.nodes.slice(1, 7)) {
        round += Math.PI + (rnd() - 0.5) * 0.6;
        const g = c.girth(s);
        const h = 0.17 + rnd() * 0.08;
        husks.push(rigged(sheath(c.at(s), g * 0.98, round, g * 0.8, h, 0.05 + rnd() * 0.12)));
      }
    }

    // The branches, from the first node high enough to hang leaf off.
    const from = c.nodes.findIndex((s) => s > c.length * (0.4 + rnd() * 0.12) && c.at(s)[1] > LOWEST);
    if (from < 0) return;
    const crown = c.nodes.slice(from);
    let bearing = rnd() * TURN;
    crown.forEach((s, k) => {
      const t = k / Math.max(1, crown.length - 1);
      const last = k === crown.length - 1;
      bearing += Math.PI + (rnd() - 0.5) * 0.9;
      // Longest a third of the way up the plume and short at its tip, so the
      // plume is a spindle.
      const reach =
        (last ? 0.8 : 0.8 + 0.5 * Math.min(1, t / 0.3) - 0.72 * Math.max(0, (t - 0.3) / 0.7)) *
        (0.85 + rnd() * 0.3) *
        Math.min(1, c.length / 8);
      const root = c.at(s);
      if (last) {
        // The culm's own tip, carried on over.
        const on = v3unit(v3add(root, c.at(s - 0.3), -1));
        branch(root, Math.atan2(on[2], on[0]), Math.asin(on[1]) - 0.15, reach, c.girth(s), k);
        return;
      }
      branch(root, bearing, 0.7 + rnd() * 0.3, reach, c.girth(s), k);
      const off = (k % 2 ? 1 : -1) * (0.75 + rnd() * 0.4);
      branch(root, bearing + off, 0.6 + rnd() * 0.3, reach * 0.62, c.girth(s), k + 1);
    });

    // One branch out of `root` on `way`, leaving at elevation `rise` and
    // arching over, and the sprays along it. `beat` alternates which hang.
    function branch(root: V3, way: number, rise: number, len: number, girth: number, beat: number): void {
      const steps = len > 0.75 && !plain ? 3 : 2;
      const pts: V3[] = [root];
      for (let j = 0; j < steps; j++) {
        const e = rise - (j * 1.1) / (steps - 1);
        const b = way + (rnd() - 0.5) * 0.2;
        pts.push(v3add(pts[j], [Math.cos(b) * Math.cos(e), Math.sin(e), Math.sin(b) * Math.cos(e)], len / steps));
      }
      twigs.push(
        rigged(loftData(pts.map(([x, y, z], j) => ({ x, y, z, r: Math.max(0.005, girth * 0.26 * (1 - j / (steps + 0.5))) })), 3)),
      );
      const along = (f: number): V3 => {
        const x = Math.min(steps - 1e-6, f * steps);
        return v3lerp(pts[Math.floor(x)], pts[Math.floor(x) + 1], x % 1);
      };
      const full = Math.max(2, Math.round(len * 3.4));
      const count = Math.max(1, Math.round(full * detail));
      const grow = Math.min(CONFIG.graphics.foliage.maxGrow, Math.sqrt(full / count));
      for (let j = 0; j < count; j++) {
        const o = mulberry32(Math.floor(rnd() * 4294967296));
        const p = along(count === 1 ? 0.9 : 0.4 + (0.6 * j) / (count - 1));
        // Off to alternate sides, and the last straight off the end.
        const flank = j === count - 1 ? 0 : (j % 2 ? 1 : -1) * (0.6 + o() * 0.5);
        const b = way + flank + (o() - 0.5) * 0.4;
        // Every other one lies out over the branch and the rest hang under it.
        const over = (j + beat) % 2 === 0;
        const e = (over ? -0.45 : -1) + (o() - 0.5) * 0.35;
        const d: V3 = [Math.cos(b) * Math.cos(e), Math.sin(e), Math.sin(b) * Math.cos(e)];
        // Facing up as far as a sheet reaching along `d` can, rolled a little,
        // or a plume is all edges from the ground.
        const up = v3unit(v3add([0, 1, 0], d, -d[1]));
        const m = v3unit(v3add(up, [-Math.sin(b), 0, Math.cos(b)], (o() - 0.5) * 1.1));
        // The one normal it is lit by is the PLUME's there: out from the culm,
        // a little out from the stand, up over a branch and level under it.
        const face = v3unit([
          Math.cos(b) * 0.55 + p[0] * 0.14 + (o() - 0.5) * 0.36,
          (over ? 0.75 : 0.08) + (o() - 0.5) * 0.36,
          Math.sin(b) * 0.55 + p[2] * 0.14 + (o() - 0.5) * 0.36,
        ]);
        const light = (over ? 0.42 : 0) + ((p[1] - LOWEST) / (TOP - LOWEST)) * 0.45 + (o() - 0.5) * 0.26;
        const reach = 0.62 * grow * (0.82 + o() * 0.36) * Math.min(1, 0.75 + len * 0.25);
        const leaf = rigPhase(p[0] * 3.7 + p[2] * 1.3, p[1] + ci);
        spray(light > 0.38 ? lit : shade, p, m, d, face, reach, plain, o, (q, tilt) => rigAt(q, tilt, leaf));
      }
      // The short one of a pair lies in the long one's shade.
      if (len > 0.6) pods.push(pod(along(0.3), along(1), 0.2 + len * 0.05, 0.12));
    }
  });

  const root = undergrowth(mats, own);
  const part = (name: string, data: GeometryBuffer[] | Sheet, material: ReturnType<typeof mats.get>, cast: Cast): void =>
    crownPart(root, name, data, material, cast !== "only", cast);
  const through = CONFIG.graphics.translucency.canopy;
  // Leaf first: the merge keeps the order, so the depth test rejects the culm
  // behind a plume instead of shading it.
  part("bamboo-leaf-lit", lit, mats.getLeaf(LEAF_LIT, through), "none");
  part("bamboo-leaf", shade, mats.getLeaf(LEAF, through), "none");
  part("bamboo-node", nodes, mats.get(NODE), "casts");
  part("bamboo-husk", husks, mats.get(HUSK), "casts");
  part("bamboo-culm", green, mats.get(CULM), "casts");
  part("bamboo-culm-old", old, mats.get(CULM_OLD), "casts");
  part("bamboo-twig", twigs, mats.get(CULM_OLD), "none");
  part("bamboo-shade", pods, mats.get(CULM), "only");
  return root;
}

/**
 * The culms of one stand: laid out on a spiral so no two share a spot, the
 * outer ones leaning out, one in four a young thin one. Each runs straight for
 * two fifths of itself and curls over beyond it.
 */
function standOf(own: () => number): Culm[] {
  const count = 8 + Math.floor(own() * 4);
  const turn = own() * TURN;
  return Array.from({ length: count }, (_, i) => {
    const out = Math.sqrt((i + 0.35) / count);
    const b = turn + i * 2.39996 + (own() - 0.5) * 0.7;
    const off = 1.05 * out + (own() - 0.5) * 0.16;
    const young = i % 4 === 3;
    const length = young ? 5.8 + own() * 1.6 : 8.4 + own() * 1.9;
    const thick = young ? 0.032 + own() * 0.008 : 0.052 + own() * 0.022;
    // Out from the middle, the nearer the middle the less it matters which way.
    const way = b + (own() - 0.5) * (1.6 - out);
    const lean = 0.015 + 0.06 * out + (own() - 0.5) * 0.05;
    const nod = 0.55 + own() * 0.5;
    const wander = (own() - 0.5) * 0.5;

    const STEP = 0.2;
    const pts: V3[] = [[Math.cos(b) * off, -SUNK, Math.sin(b) * off]];
    for (let s = -SUNK; s < length + STEP; s += STEP) {
      const t = Math.max(0, s / length);
      const tip = lean + nod * Math.max(0, (t - 0.42) / 0.58) ** 2.1;
      const a = way + wander * t;
      pts.push(v3add(pts[pts.length - 1], [Math.cos(a) * Math.sin(tip), Math.cos(tip), Math.sin(a) * Math.sin(tip)], STEP));
    }
    const at = (s: number): V3 => {
      const x = Math.min(pts.length - 1.001, Math.max(0, (s + SUNK) / STEP));
      return v3lerp(pts[Math.floor(x)], pts[Math.floor(x) + 1], x % 1);
    };

    const nodes: number[] = [];
    for (let s = 0.1 + own() * 0.12; s < length - 0.12; ) {
      nodes.push(s);
      const t = s / length;
      const gap = 0.17 + 0.3 * Math.min(1, t / 0.22) - 0.17 * Math.max(0, (t - 0.55) / 0.45);
      s += gap * (young ? 0.86 : 1) * (0.92 + own() * 0.16);
    }
    return {
      foot: at(0),
      length,
      young,
      phase: rigPhase(b, i + off),
      nodes,
      at,
      girth: (s: number) => thick * (1 - 0.86 * Math.max(0, s / length) ** 1.5) + 0.004,
    };
  });
}

/**
 * What stands at the foot and does not sway: one to three SHOOTS, each a cone
 * in lapped, pointed sheaths, and up to two STUMPS cut off level, open at the
 * top. Returns the stand's root part, which is the shoots.
 */
function undergrowth(mats: CelMaterialFactory, own: () => number): Part {
  const dark: GeometryBuffer[] = [];
  const pale: GeometryBuffer[] = [];
  const cut: GeometryBuffer[] = [];
  const collars: GeometryBuffer[] = [];
  const bores: GeometryBuffer[] = [];
  const shoots = 1 + Math.floor(own() * 3);
  for (let i = 0; i < shoots; i++) {
    const b = own() * TURN;
    const off = 0.75 + own() * 0.6;
    const h = 0.34 + own() * 0.55;
    const g = 0.055 + h * 0.04;
    const [x, z] = [Math.cos(b) * off, Math.sin(b) * off];
    const [tx, tz] = [(own() - 0.5) * 0.14, (own() - 0.5) * 0.14];
    const wide = (u: number): number => g * (1 - 0.95 * Math.min(1, u) ** 1.9);
    const at = (u: number): V3 => [x + tx * u * u, h * u, z + tz * u * u];
    const ring = (u: number): Ring => ({ x: at(u)[0], y: at(u)[1], z: at(u)[2], r: wide(u) });
    dark.push(loftData([{ x, y: -SUNK, z, r: g }, ring(0), ring(0.35), ring(0.65), ring(0.88), ring(1)], 6));
    // Each laid to the cone's own slope, so it laps the next one and its point
    // is all that stands off.
    const turn = own() * TURN;
    const LAPS = 9;
    for (let k = 0; k < LAPS; k++) {
      const u = (k / LAPS) * 0.8;
      const l = 0.36 - 0.1 * u;
      const slope = Math.atan2(wide(u) - wide(u + l) * 1.12, h * l);
      (k % 2 ? dark : pale).push(sheath(at(u), wide(u) * 0.94, turn + k * 2.4, wide(u) * 0.74, h * l, -slope));
    }
  }
  const stumps = Math.floor(own() * 3);
  for (let i = 0; i < stumps; i++) {
    const b = own() * TURN;
    const off = 0.55 + own() * 0.6;
    const h = 0.18 + own() * 0.35;
    const g = 0.055 + own() * 0.018;
    const ring = (y: number, k: number): Ring => ({ x: Math.cos(b) * off, y, z: Math.sin(b) * off, r: g * k });
    cut.push(loftData([ring(-SUNK, 1), ring(h, 1), ring(h + 0.001, 0.74), ring(h - 0.08, 0.7)], 7));
    collars.push(loftData([ring(h * 0.45, 1.01), ring(h * 0.45 + 0.024, 1.12), ring(h * 0.45 + 0.034, 1)], 7));
    bores.push(loftData([ring(h - 0.079, 0.72), ring(h - 0.08, 0.01)], 7));
  }
  const root = new Part("bamboo-shoots", dark[0].merge(dark.slice(1)));
  root.material = mats.get(SHOOT);
  crownPart(root, "bamboo-shoot-lap", pale, mats.get(SHOOT_LIT), false);
  crownPart(root, "bamboo-stump", cut, mats.get(CULM_OLD), false);
  crownPart(root, "bamboo-stump-node", collars, mats.get(NODE), false);
  crownPart(root, "bamboo-bore", bores, mats.get(HOLLOW), false);
  return root;
}

/**
 * One SHEATH, a pointed plate standing on a stem at `p`: `off` out from its
 * middle on bearing `a`, `half` its half-width and `h` its height, its point
 * tipped `tip` radians out (in, under 0).
 */
function sheath(p: V3, off: number, a: number, half: number, h: number, tip: number): GeometryBuffer {
  const plate = prismData(
    [
      [-half, 0],
      [half, 0],
      [half * 0.8, h * 0.55],
      [0, h],
      [-half * 0.8, h * 0.55],
    ],
    0.01,
  );
  plate.transform(
    Matrix.RotationYawPitchRoll(a, tip, 0).multiply(
      Matrix.Translation(p[0] + Math.sin(a) * off, p[1], p[2] + Math.cos(a) * off),
    ),
  );
  return plate;
}

/**
 * One SPRAY of leaf: the end of a twig rooted at `p`, facing `m` and reaching
 * along `d`, about `L` from its root to its furthest point. Four or five blades
 * set to alternate sides along it, wide apart at its root and closing toward
 * the one that carries on off its tip, each broadest a third of the way out and
 * hanging by its own weight.
 *
 * It is one tone — `face` is every vertex's normal — and one open sheet, drawn
 * from both sides (`CelMaterialFactory.getLeaf`). `rig` takes how far across
 * the spray a vertex is, inside the 1 `boughRig` holds, so it turns whole on
 * its twig.
 */
function spray(
  into: Sheet,
  p: V3,
  m: V3,
  d: V3,
  face: V3,
  L: number,
  plain: boolean,
  rnd: () => number,
  rig: (q: V3, tilt: number) => [number, number],
): void {
  const side = v3cross(m, d);
  const blades = (plain ? 4 : 5) - (rnd() < 0.3 ? 1 : 0);
  const hand = rnd() < 0.5 ? 1 : -1;
  for (let i = 0; i < blades; i++) {
    const u = i / (blades - 1);
    const a = (i % 2 ? hand : -hand) * (0.95 - 0.8 * u) * (0.8 + rnd() * 0.4) + (rnd() - 0.5) * 0.14;
    const l = L * (0.56 + rnd() * 0.24);
    const w = L * (0.066 + rnd() * 0.018);
    const dir = v3add(v3add([0, 0, 0], d, Math.cos(a)), side, Math.sin(a));
    const across = v3cross(m, dir);
    const foot = v3add(p, d, u * L * 0.34);
    const lift = 0.02 + rnd() * 0.1;
    const droop = 0.14 + rnd() * 0.22;
    // A point `f` of the way out along the blade, `x` half-widths across it.
    const at = (f: number, x: number): number => {
      const flat = v3add(v3add(v3add(foot, dir, f * l), across, x * w), m, lift * f * l);
      const q = v3add(flat, [0, -1, 0], droop * f * f * l);
      return sheetVert(into, q, face, rig(q, Math.sin(a) * f * 0.9));
    };
    const [root, near, far, tip] = [at(0, 0), at(0.36, 1), at(0.36, -1), at(1, 0)];
    into.indices.push(root, near, far, near, tip, far);
  }
}

/**
 * What CASTS for one branch's leaf (`shadowOnly`): a closed lozenge from `a` to
 * `b` along the branch, `wide` either side and `deep` above and below, sunk a
 * little under it as the leaf is. Inside the leaf, because the sun's maps
 * record BACK faces (`CrownSpec.shade`).
 */
function pod(a: V3, b: V3, wide: number, deep: number): GeometryBuffer {
  const side = v3unit(v3cross([0, 1, 0], v3add(b, a, -1)));
  const mid = v3add(v3lerp(a, b, 0.5), [0, -1, 0], deep * 0.6);
  const pts: V3[] = [
    a,
    b,
    v3add(mid, side, wide),
    v3add(mid, side, -wide),
    v3add(mid, [0, 1, 0], deep),
    v3add(mid, [0, -1, 0], deep),
  ];
  const positions = pts.flat();
  const normals = pts.flatMap((q) => v3unit(v3add(q, mid, -1)));
  const indices: number[] = [];
  for (const end of [0, 1]) {
    for (const flank of [2, 3]) {
      for (const cap of [4, 5]) {
        const out = [0, 1, 2].map((k) => normals[end * 3 + k] + normals[flank * 3 + k] + normals[cap * 3 + k]);
        tri(indices, positions, end, flank, cap, out);
      }
    }
  }
  return new GeometryBuffer({ positions, normals, indices, uvs: new Array<number>(12).fill(0) });
}
