/**
 * props/pine.ts — buildPine: the spruce-habit conifer. Part of the scatter set:
 * follows the contract in `./index.ts`.
 */
import { CONFIG } from "../../config";
import type { CelMaterialFactory } from "../../shaders/CelShader";
import { GeometryBuffer } from "../../geometry/buffer";
import { Part } from "../parts";
import { mulberry32 } from "../rng";
import { boughRig, frondBend, rigPhase } from "../sway";
import { crownPart, fan, PLAIN, rigVerts } from "./crown";
import { type Flat, loft, loftData, newSheet, prism, type Ring, type Sheet, sheetVert, tri, type V3, v3add, v3cross, v3unit } from "./geometry";
import { BARK, NEEDLE, NEEDLE_LIT } from "./palette";

/**
 * How many draws `buildPine` takes from the shared scatter stream — the number
 * the four-cone pine it replaced took (the lean, then four per tier), and fixed
 * there, so redrawing the tree moved no prop on any map it stands on. See its
 * header.
 */
export const PINE_SHARED_DRAWS = 17;

/**
 * The share of a bough's sprays its middle drawing is laid with; the far one's
 * bough is a single spray (`buildPine`'s `level`).
 */
const MIDDLE_SPRAYS = 0.6;

/**
 * Living pine: a planted conifer of the spruce habit — a straight, fluted bole
 * on a flare of root knees, and some sixty BOUGHS up it in close whorls, each
 * leaving the bole, sagging under its own weight and lifting again at its tip,
 * and feathered down both sides with SPRAYS of needles. The hilltop woods on
 * Harrowmead, Skarnvik's few in the snow, the plantings on Coldharbour and the
 * pines on Cinderhaven's two arms are all this tree at different scales.
 *
 * **The silhouette is a CONE with a ragged edge**, and that is the whole
 * difference between this tree and the ash (`buildAshTree`) at two hundred
 * metres; the rim's woods (`RIM_WOOD`) are the same cone in the same paint.
 * Closer in it follows the ash's rules, which hold of needles as of leaf:
 *
 * - **There is no shell under the needles.** A crown of closed whorls is a
 *   stack of slabs from underneath, which is where a player stands.
 * - **What fills it is a broad dark spray hung under each bough**, behind the
 *   lit ones: without it the bole and the sky show through and it reads as thin.
 * - **A spray is one tone** (`CelMaterialFactory.getLeaf`), lit off the CONE's
 *   normal where it hangs and never its own facets, and the two greens go by
 *   where on the tree it is: the light one on the outer ends of the boughs and
 *   up the crown, the dark one in toward the bole. A spray's dark side is the
 *   shade the bough above throws.
 * - **The needles cast nothing; seven star-rimmed cones inside them do**
 *   (`metadata.shadowOnly`, in no picture), closed as the sun's map needs.
 *
 * The crown is RIGGED on the ash's `bough` layer: every bough bends from its own
 * root in the bole, which does not move, and every spray turns whole on it.
 *
 * Four things about it are load-bearing rather than decorative:
 *
 * - **The lowest needle is over 1.84 m**, clear of the 1.7 m hit sphere: the
 *   collider is the trunk only (see `PROP_BODIES`), so boughs hanging at chest
 *   height would be foliage you can shoot straight through. No vertex of a
 *   spray is laid under `LOWEST`, and that is held where it is laid.
 * - **The crown tops out at 6.95 m**, inside `PROP_BODIES.pine.visualTop`
 *   (7.0), which is frozen.
 * - **The bole stays inside the collider's 0.31 m half-width** from 0.3 m up,
 *   flutes and bow included, so the column a round stops on is the column you
 *   see; the root knees are what is outside it and they are under 0.35 m
 *   there, falling to a few centimetres — a thing a boot steps over.
 * - **Its detail comes from a stream of its OWN.** `rng` is the map's shared
 *   scatter stream and every draw from it moves every prop after this one, so
 *   this takes exactly `PINE_SHARED_DRAWS` from it — the first the lean and
 *   the seed of `own`, the rest taken and not spent. Each bough has a stream
 *   off that, so `detail` and `level` lay fewer sprays without moving one.
 *
 * `detail` is the foliage setting: the share of its sprays a bough carries,
 * each longer for the ones left out, and under `PLAIN` cut plainer. `level` is how far off this drawing is for
 * (`CONFIG.graphics.culling.levels`): 0 the tree above, 1 the middle one, with
 * three fifths of the sprays and no wood in its boughs, and 2 the far, whose every bough is
 * one spray. Neither coarser one casts, and the middle keeps the near bole.
 *
 * Budgeted as DRESSING: some six hundred stand on Harrowmead and on
 * Coldharbour each, so a vertex here is six hundred in the scene.
 */
export function buildPine(
  mats: CelMaterialFactory,
  rng: () => number,
  _sub: () => number = rng,
  detail = 1,
  level = 0,
): Part {
  const far = level > 1;
  // Cut plainer: a side spray one shoulder a side, and no wood in the boughs.
  const plain = level > 0 || detail < PLAIN;
  const bark = mats.get(BARK);
  // Translucent, so a pine with the light behind it has a lit edge, and a stand
  // of them between you and the moon is a screen you see light past.
  const needle = mats.getLeaf(NEEDLE, CONFIG.graphics.translucency.foliage);
  const needleLit = mats.getLeaf(NEEDLE_LIT, CONFIG.graphics.translucency.foliage);
  // A fifth of the dead tree's lean, because a dead trunk reads as FAILING and
  // a live one has to read as the thing that hasn't. The first shared draw and
  // the seed of this tree's own stream (see the header).
  const lean = rng();
  const own = mulberry32(Math.floor(lean * 4294967296) ^ 0x3c1e9d27);
  for (let i = 1; i < PINE_SHARED_DRAWS; i++) rng();

  // Everything below is in the trunk's own frame, whose origin is 3.2 m up
  // (MapBuilder scales that and stands it on the ground), so a height above
  // the FOOT is `h + FOOT`.
  const FOOT = -3.2;
  // The bole's girth, as [height above the foot, radius]: a flare into the
  // roots, then a column tapering to a leader that dies inside the top whorl.
  // Inside the collider's 0.31 m half-width from 0.3 m up, flutes included.
  const GIRTH: readonly Flat[] = [
    [-0.4, 0.4],
    [0, 0.38],
    [0.3, 0.285],
    [1.0, 0.26],
    [1.9, 0.235],
    [3.2, 0.15],
    [4.8, 0.09],
    [6.7, 0.03],
  ];
  // A conifer's bole is the straightest thing in a wood; what it has is a
  // slight bow, most of it in the middle of the height.
  const bowDir = own() * Math.PI * 2;
  const bowAmp = 0.02 + own() * 0.03;
  const bole = (h: number): Ring => {
    let r = GIRTH[GIRTH.length - 1][1];
    for (let i = 1; i < GIRTH.length; i++) {
      if (h <= GIRTH[i][0]) {
        const [h0, r0] = GIRTH[i - 1];
        const [h1, r1] = GIRTH[i];
        r = r0 + ((r1 - r0) * (h - h0)) / (h1 - h0);
        break;
      }
    }
    const w = bowAmp * Math.sin(Math.PI * Math.min(1, Math.max(0, h / 6.7)));
    return { x: Math.cos(bowDir) * w, y: h + FOOT, z: Math.sin(bowDir) * w, r };
  };
  const SIDES = far ? 4 : 7;
  // Deeper than the ash's flutes: pine bark is plates and furrows, and a
  // section this far out of round is what the bands find as bark running up.
  const flute = Array.from({ length: 7 }, () => (own() - 0.5) * 0.12).slice(0, SIDES);
  const trunk = loft(
    "pine-trunk",
    // The far one's fewer sides are cut inside the near one, which casts for
    // it: so it is as much wider, and not in its own shade.
    GIRTH.filter((_, i) => !far || i % 3 === 1).map(([h]) => {
      const b = bole(h);
      return far ? { ...b, r: b.r * 1.3 } : b;
    }),
    SIDES,
    flute,
  );
  trunk.position.y = -FOOT;
  trunk.material = bark;
  trunk.rotation.z = (lean - 0.5) * 0.04;

  // Root knees: the flare breaking into low spurs where the bole meets the
  // ground, shallower than the ash's — a conifer roots wide and flat. Under
  // 0.35 m where they leave the collider, sunk 0.4 m under the foot so a
  // slope the tree does not know it stands on cannot lift one out.
  const knees = own() < 0.5 ? 4 : 5;
  const kneeTurn = own() * Math.PI * 2;
  for (let i = 0; i < knees; i++) {
    const a = (i / knees) * Math.PI * 2 + kneeTurn + (own() - 0.5) * 0.6;
    const end = 0.52 + own() * 0.25;
    if (far) continue;
    const knee = prism(
      `pine-knee${i}`,
      [
        [0.1, -0.4],
        [0.1, 0.45],
        [0.26, 0.3],
        [0.4, 0.12],
        [end, 0.03],
        [end - 0.05, -0.4],
      ],
      [0.17, 0.17, 0.15, 0.11, 0.06, 0.06],
      // Inside the bole, and under the ground.
      { skip: [0, 5] },
    );
    knee.parent = trunk;
    knee.position.y = FOOT;
    knee.rotation.y = a;
    knee.material = bark;
  }

  // The CROWN. A height up the bole has a REACH, the cone's half-width there.
  const LOWEST = 1.89 + FOOT;
  const FIRST = 2.95;
  const TOP = 6.93;
  const reachAt = (h: number): number => 0.2 + 1.55 * Math.pow(Math.max(0, (6.75 - h) / (6.75 - FIRST)), 0.76);
  const lit = newSheet();
  const shade = newSheet();
  const wood: GeometryBuffer[] = [];

  // One SPRAY of needles: rooted at `p`, reaching `L` along `d` in the sheet
  // that `m` faces out of, `w` its half-width as a share of its length. A blunt
  // point with a shoulder or two cut down each side; the fewer, the plainer.
  const spray = (
    into: Sheet,
    p: V3,
    d: V3,
    m: V3,
    L: number,
    w: number,
    face: V3,
    cuts: number,
    rnd: () => number,
    rig: (q: V3, tilt: number) => [number, number],
  ): void => {
    const side = v3unit(v3cross(m, d));
    const droop = 0.1 + rnd() * 0.12;
    const at = (x: number, y: number): number => {
      const q = v3add(v3add(v3add(p, side, x * w * L), d, y * L), m, -droop * (y * y + x * x * 0.4) * L);
      return sheetVert(into, [q[0], Math.max(q[1], LOWEST), q[2]], face, rig(q, x * 0.7));
    };
    const root = at(0, 0);
    const edge = (s: number): number[] => {
      const out: number[] = [];
      for (let c = 0; c < cuts; c++) {
        // A shoulder swept forward, and the notch in ahead of it.
        const y = 0.3 + (c / cuts) * 0.62;
        const x = 1 - (c / cuts) * 0.5;
        out.push(at(s * x, y + (rnd() - 0.5) * 0.08));
        if (c + 1 < cuts || cuts > 1) out.push(at(s * x * 0.52, y + 0.05));
      }
      return out;
    };
    fan(into, root, [...edge(-1), at((rnd() - 0.5) * 0.3, 1), ...edge(1).reverse()]);
  };

  // One BOUGH, out of the bole at height `h` on bearing `a`.
  const bough = (h: number, a: number, seed: number): void => {
    const rnd = mulberry32(seed);
    const up = (h - FIRST) / (TOP - FIRST);
    const reach = reachAt(h) * (0.84 + rnd() * 0.3);
    const phase = rigPhase(a, h);
    const root = bole(h);
    const out: V3 = [Math.sin(a), 0, Math.cos(a)];
    const side: V3 = [Math.cos(a), 0, -Math.sin(a)];
    // Down from the bole and up at the tip, and the higher the more it climbs:
    // the old boughs hang and the young ones stand.
    const slope = -0.6 + up * 1.05 + (rnd() - 0.5) * 0.14;
    const lift = 0.34 * (1 - up);
    const along = (f: number): V3 => {
      const y = slope * f - 0.12 * Math.sin(Math.PI * f) + lift * f * f * f;
      return [root.x + out[0] * f * reach, root.y + y * reach, root.z + out[2] * f * reach];
    };
    const rigAt = (f: number, tilt: number, leaf: number): [number, number] =>
      boughRig(frondBend(f) * Math.min(1, reach / 1.7), phase, tilt, leaf);
    // How far out along the bough a point is.
    const fOf = (q: V3): number => ((q[0] - root.x) * out[0] + (q[2] - root.z) * out[2]) / reach;
    // One spray at `f` along it, turned `turn` off the bough's own heading.
    const lay = (f: number, turn: number, L: number, w: number, cuts: number, hung = far ? 0.5 : 0): void => {
      const own2 = mulberry32(Math.floor(rnd() * 4294967296));
      const p = along(f);
      // A HUNG spray is the bough's whole length in one, steeper than the bough
      // is: a shingle from the side, where a level one is a line with the bole
      // showing over it.
      const q = along(hung ? 1 : Math.min(1, f + 0.12));
      const t = v3unit(v3add(q, p, -1));
      const c = Math.cos(turn);
      const sn = Math.sin(turn);
      // The side ones hang from the bough a little, as a spruce's do.
      const d = v3unit(v3add(v3add([t[0] * c, t[1] * c, t[2] * c], side, sn), [0, 1, 0], -(hung || (up < 0.12 ? 0.3 : 0.72) * Math.abs(sn)) + (own2() - 0.5) * 0.16));
      const m0: V3 = [side[1] * t[2] - side[2] * t[1], side[2] * t[0] - side[0] * t[2], side[0] * t[1] - side[1] * t[0]];
      const n0 = v3unit(m0[1] < 0 ? [-m0[0], -m0[1], -m0[2]] : m0);
      const m = v3unit(v3add(n0, d, -(n0[0] * d[0] + n0[1] * d[1] + n0[2] * d[2])));
      const face = v3unit([
        out[0] * 0.66 + d[0] * 0.3 + (own2() - 0.5) * 0.4,
        // The more level it lies the more it looks up, and holds a map's snow.
        1.35 + d[1] * (far ? 0.55 : 0.75) + (own2() - 0.5) * 0.4,
        out[2] * 0.66 + d[2] * 0.3 + (own2() - 0.5) * 0.4,
      ]);
      const leaf = rigPhase(p[0] * 3.7 + d[0], p[1] + p[2] * 1.3);
      const light = f * 0.75 + up * 0.35 + (own2() - 0.5) * 0.4;
      spray((far || !hung) && light > 0.62 ? lit : shade, p, d, m, L, w, face, cuts, own2, (v, tilt) => rigAt(fOf(v), tilt, leaf));
    };
    if (far) {
      lay(0, 0, reach * 1.2, 0.56, 2);
      return;
    }
    // The bough's MASS: one broad dark spray hung under it, in behind the rest,
    // which is what a gap between two of them shows rather than the sky or the
    // bole. An open sheet like any other, so there is still nothing solid here.
    lay(0.02, 0, reach * 0.92, 0.5, plain ? 1 : 2, up < 0.12 ? 0.22 : 0.62);
    const full = Math.max(2, Math.round(1.6 + reach * 2.7));
    const n = Math.max(1, Math.round(full * (level > 0 ? Math.min(detail, MIDDLE_SPRAYS) : detail)));
    const grow = Math.sqrt(full / n);
    for (let k = 0; k < n; k++) {
      const f = 0.06 + (0.78 * (k + 0.5)) / n;
      for (const s of [-1, 1]) {
        const L = (0.24 + reach * 0.32 * (1 - 0.45 * f)) * (0.85 + rnd() * 0.3) * grow;
        lay(f + (rnd() - 0.5) * 0.08, s * (1.0 - 0.4 * f + (rnd() - 0.5) * 0.24), L, 0.23, plain ? 1 : 2);
      }
    }
    // The bough's own end.
    lay(0.6, 0, reach * 0.5, 0.24, level > 0 ? 1 : 2);
    if (plain) return;
    // Its wood, seen from under it and in at the bole.
    const r = 0.018 + reach * 0.012;
    wood.push(
      rigVerts(
        loftData(
          [0, 0.45, 0.85].map((f, i) => {
            const p = along(f);
            return { x: p[0], y: p[1] - 0.015, z: p[2], r: r * (1 - i * 0.38) };
          }),
          3,
        ),
        (v) => rigAt(fOf(v), 0, 0),
      ),
    );
  };

  // The WHORLS, closing up toward the top, each turned by the golden angle so no
  // bough stands over the one below, and none quite level with its fellows.
  const boughSeed = Math.floor(own() * 4294967296);
  let whorl = 0;
  let count = 0;
  for (let h = FIRST; h < 6.55; whorl++) {
    const n = Math.max(3, Math.round(3.4 + reachAt(h) * 2.6));
    const turn = whorl * 2.39996 + own() * 0.5;
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + (own() - 0.5) * 0.45) / n) * Math.PI * 2;
      bough(h + (own() - 0.35) * 0.2, a, (boughSeed + count++ * 7919) >>> 0);
    }
    h += 0.27 + reachAt(h) * 0.05;
  }
  // The LEADER: sprays standing straight up round the crown's point.
  {
    const p = bole(6.35);
    const spires = far ? 2 : 3;
    for (let i = 0; i < spires; i++) {
      const a = (i / spires) * Math.PI + own() * 0.3;
      const m: V3 = [Math.sin(a), 0, Math.cos(a)];
      const leaf = rigPhase(a, 3);
      spray(lit, [p.x, p.y, p.z], [0, 1, 0], m, (TOP - 6.35) * (0.9 + own() * 0.1), 0.24, v3unit([m[0], 0.5, m[2]]), 1, own, (_, tilt) => boughRig(0, 0, tilt * 0.4, leaf));
    }
  }

  // Leaf first: the merge keeps the order, so the depth test rejects the wood
  // behind a spray instead of shading it.
  crownPart(trunk, "pine-needles-lit", lit, needleLit, true, "none");
  crownPart(trunk, "pine-needles", shade, needle, true, "none");
  crownPart(trunk, "pine-boughs", wood, bark, true, "none");
  if (level === 0) {
    const cones = Array.from({ length: 7 }, (_, w) => {
      const h = FIRST - 0.55 + w * 0.68;
      return coneShade(bole(h - 0.1), bole(Math.min(6.8, h + 1.25)), reachAt(Math.max(FIRST, h + 0.4)) * 0.84, Math.max(4, 9 - w), w * 2.39996);
    });
    crownPart(trunk, "pine-shade", cones, bark, false, "only");
  }
  return trunk;
}

/**
 * What CASTS for a stretch of the crown (`shadowOnly`): a closed cone from
 * `foot` to `apex` with a star for a rim, `points` of them `r` out, inside the
 * needles, because the sun's maps record back faces.
 */
function coneShade(foot: Ring, apex: Ring, r: number, points: number, turn: number): GeometryBuffer {
  const positions: number[] = [apex.x, apex.y, apex.z, foot.x, foot.y + (apex.y - foot.y) * 0.3, foot.z];
  const normals: number[] = [0, 1, 0, 0, -1, 0];
  const indices: number[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = turn + (i / (points * 2)) * Math.PI * 2;
    const k = i % 2 === 0 ? r : r * 0.62;
    positions.push(foot.x + Math.sin(a) * k, foot.y + (i % 2 === 0 ? 0 : 0.12), foot.z + Math.cos(a) * k);
    normals.push(Math.sin(a), 0, Math.cos(a));
  }
  for (let i = 0; i < points * 2; i++) {
    const a = 2 + i;
    const b = 2 + ((i + 1) % (points * 2));
    const mid: V3 = [normals[a * 3] + normals[b * 3], 0, normals[a * 3 + 2] + normals[b * 3 + 2]];
    tri(indices, positions, 0, a, b, [mid[0], 0.6, mid[2]]);
    tri(indices, positions, 1, a, b, [0, -1, 0]);
  }
  return new GeometryBuffer({ positions, normals, indices, uvs: new Array<number>((positions.length / 3) * 2).fill(0) });
}
