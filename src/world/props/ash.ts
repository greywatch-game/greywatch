/**
 * props/ash.ts — buildAshTree: the hedgerow ash, its clumps of leaf and its
 * colours. Part of the scatter set: follows the contract in `./index.ts`.
 */
import { GeometryBuffer } from "../../geometry/buffer";
import { Matrix } from "../../math";
import { CONFIG } from "../../config";
import type { CelMaterialFactory } from "../../shaders/CelShader";
import { Part } from "../parts";
import { mulberry32 } from "../rng";
import { boughRig, frondBend, rigPhase } from "../sway";
import {
  type Billow,
  type Cast,
  crownPart,
  rigVerts,
} from "./crown";
import {
  type Flat,
  geodesic,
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
  v3unit,
} from "./geometry";
import { VINE } from "./palette";

// The temperate BROADLEAF, and all three of these are picked against the pine
// standing next to it rather than in the abstract — see `buildAshTree`, whose
// whole job is to be a second tree you can tell apart at two hundred metres.
// Pale grey-green bark, because at that range the only things left of a tree
// are its shape and its VALUE, and a bole a shade lighter than the conifer's is
// half of the difference before a single leaf is drawn.
const ASH_BARK = "#6b6553";
// Summer leaf: warmer and yellower than `NEEDLE`, which is the other half. A
// hedgerow ash in July is the lightest green in a farming valley and a spruce
// belt is the darkest, so the pair should not be a hue apart at fifty metres
// and the same grey at two hundred. Two greens, by how much of the sky a patch
// of leaf is under: olive rather than emerald, or a low gold sun turns the lit
// one to enamel.
const ASH_LEAF = "#44682c";
const ASH_LEAF_LIT = "#688738";
// Ivy on a hedgerow bole: darker and bluer than the ash's own leaf, as ivy is
// against anything deciduous, so the climber reads as a second plant on the
// tree rather than as the crown leaking down it.
const IVY = "#2a3f2b";

/**
 * How many draws `buildAshTree` takes from the shared scatter stream — the
 * number the plate crown it replaced took, and fixed there, so redrawing the
 * tree moved no prop on the map. See its header.
 */
export const ASH_SHARED_DRAWS = 56;

/**
 * Hedgerow ash: a pale, faintly ridged bole on a flare of root knees, forking
 * a little over head height into three or four boughs that climb out at a
 * steep angle, each throwing a side branch, and a crown of CLUMPS — some two
 * dozen cushions of leaf on forking twigs, lit yellow-green on their tops and
 * dark in their bellies, with sky and branches between them. The temperate BROADLEAF, and
 * the counterpart to the pine in the same way the jungle palm is the
 * counterpart to nothing. A third of them carry ivy.
 * `reference-media/ash-tree.jpg` is the target.
 *
 * **Why a farming valley needed a second tree at all.** A vale dressed in one
 * conifer is a plantation, not farmland: every stand reads as the same dark
 * cone at every distance, so a shelterbelt, a copse and a field boundary all
 * say the same thing, and the ground between them reads as empty rather than
 * as fields. What breaks that is a tree with a different SILHOUETTE — a bare
 * bole under a broad crown against a cone that goes to the ground — because
 * silhouette is the one thing that survives to the far side of a 400 m map.
 * The bark and leaf tones (`ASH_BARK`, `ASH_LEAF`) are the second and third
 * differences and both were chosen against the pine's, not on their own.
 *
 * **What makes a mass of leaf read as leaf in this look is its EDGE and its
 * TONE**, because a face here is one value per band and a line is drawn only
 * where depth steps:
 *
 * - **There is no ball in a clump.** It is patches of leaf round nothing but a
 *   thin lining (`leafClump`), reaching out from its middle: standing on
 *   the crest, hanging off the shoulders, running out level underneath, each
 *   over the next. Leaf laid ON a solid is a solid with leaf on it, however
 *   much is laid, and a player looks up at a crown from right underneath.
 * - **A patch is five or six small leaves and ONE tone** (`leafPatch`), and the
 *   tone is the CLUMP's: lit off the normal the clump has where the patch lies
 *   (`CelMaterialFactory.getLeaf`), never off the leaf's own facets, which would
 *   break every leaf into a light sliver and a dark one. So a clump is a light
 *   top, a middle and a dark belly, and where two of those meet the edge is leaf.
 * - **The clumps stand APART** (`clumped`), one over each bough's tip and
 *   smaller ones off to its sides, each on wood that can be seen to carry it.
 *
 * The two greens go by where on the crown a patch is, so the light one is the
 * tops of the upper clumps rather than a scatter.
 *
 * **The leaf casts no shadow; a shape inside each clump casts it**
 * (`clumpShade`, `metadata.shadowOnly`), and is in no picture. A patch lies a
 * few centimetres off the next, which is the sun map's bias and under its
 * texel, so patches that shadowed each other would chop every one of them into
 * specks and stripes — and an open sheet is no caster for a map of back faces.
 *
 * **The whole crown is RIGGED** (the `bough` layer, `world/sway.ts`), and that
 * is what lets the leaf RUSTLE rather than slide. Every vertex above the fork
 * — wood and leaf alike — is written how far it is from the FORK
 * (`frondBend` of the distance, so the crown is stiff at the fork and free at
 * its rim) and the beat of the bough it grows on; every vertex of a patch of
 * leaf is also written where it sits across that patch and the
 * patch's own phase (`boughRig`), so each patch TIPS whole on its twig
 * (`CONFIG.wind.bough.rustle`). Bend is a function of POSITION
 * alone, so a bough and the clump it buries itself in agree where they meet
 * and nothing tears; the beats differ only between boughs, and every bough
 * meets the next at the fork, where the bend is zero. So the boughs are drawn
 * swaying now too — they bend from the fork, which a vertex ramp could never
 * do honestly (`world/sway.ts`).
 *
 * Four things about the shape are load-bearing rather than decorative:
 *
 * - **The lowest leaf hangs at about 4 m and never under 3.6**, twice clear of the 1.7 m hit sphere.
 *   The collider is the bole only (see `PROP_BODIES`) — the pine's rule, and
 *   the reason the crown is carried high rather than skirted down toward the
 *   grass where it would be foliage rounds pass straight through. No
 *   clump's belly is under `LOWEST`, and that is checked where each is placed,
 *   not hoped for. It survives scaling, since
 *   the whole tree is scaled — down to the hedgerow standards a generator sows
 *   at half size, where it is still at head height. The crown tops out under 9.75 m, inside
 *   `PROP_BODIES.ashTree.visualTop` (9.9), which is frozen.
 * - **The bole stays inside the collider's 0.34 m half-width** from 0.3 m up,
 *   flutes and bend included, so the column a round stops on is the column
 *   you see. The root knees are what is outside it, and they are under 0.4 m
 *   there and fall to a few centimetres — a thing a boot steps over. The ivy is
 *   pressed to the bark, a few centimetres proud of it.
 * - **Nothing under the fork moves.** The bole carries the collider, so it is
 *   not marked; the leader and every bough are, and each leaves the bole at
 *   the fork's height or above it with a bend of nearly zero.
 * - **Its detail comes from streams of its OWN.** `rng` is the map's shared
 *   scatter stream and every draw from it moves every prop after this one, so
 *   this takes exactly `ASH_SHARED_DRAWS` from it — the first the lean and
 *   the seed of `own`, the rest taken and not spent. Everything structural is
 *   `own`'s; the clumps are a stream seeded per bough's end and the patches one
 *   per clump, so `detail` (below) can lay fewer of them without moving a bough.
 *
 * `detail` is the foliage setting (`CONFIG.graphics.foliage`): the share of
 * the patches a clump is laid with, each grown to cover what its missing
 * neighbours did. 1 is the full crown; a phone's tier lays fewer, bigger
 * patches in the same clumps on the same twigs.
 *
 * Budgeted as DRESSING: some three hundred stand on Harrowmead, so a vertex
 * here is three hundred in the scene. Some four hundred and fifty patches a
 * tree at full detail and twenty-five vertices a patch: ~14.5 k vertices a
 * tree, ~7 k at a phone's rung, and a triangle is laid once for both its sides.
 * `CONFIG.graphics.foliage` has what each costs. Built from
 * parts (`world/parts.ts`), merged to seven at most, so none of it is uploaded
 * on its way to the merge: the bole, the crown's wood, the two leaf
 * sheets, what casts for them and the ivy's two. The crown's wood is matte, so
 * it goes into the block's palette — but being RIGGED it is a merge group of
 * its own.
 *
 * Nothing here is scaled non-uniformly, for the reason `buildJungleTree`
 * states: a squashed part's normals are not renormalised by the merge.
 */
export function buildAshTree(
  mats: CelMaterialFactory,
  rng: () => number,
  _sub: () => number = rng,
  detail = 1,
): Part {
  const bark = mats.get(ASH_BARK);
  const leaf = mats.getLeaf(ASH_LEAF, CONFIG.graphics.translucency.canopy);
  const leafLit = mats.getLeaf(ASH_LEAF_LIT, CONFIG.graphics.translucency.canopy);
  // A standard left in a hedge grows up rather than out — the pine's lean, and
  // for the pine's reason: the silhouette is the crown, so a tilted bole reads
  // as a tree coming down rather than as one with character. The first shared
  // draw, and the seed of this tree's own stream (see the header).
  const lean = rng();
  const seed = Math.floor(lean * 4294967296);
  const own = mulberry32(seed ^ 0x5a17e3b1);
  // The rest of the fifty-six the plate crown took, taken and not spent: the
  // scatter stream draws each tree's yaw and the next tree's spot straight
  // after this returns, so a draw fewer here moves every prop on Harrowmead.
  for (let i = 1; i < ASH_SHARED_DRAWS; i++) rng();

  // Everything below is in the trunk's own frame, whose origin is 4.3 m up
  // (MapBuilder scales that and stands it on the ground), so a height above
  // the FOOT is `h + FOOT`.
  const FOOT = -4.3;
  // The bole's girth, as [height above the foot, radius]: a flare into the
  // roots, the column, and the leader running on up the middle of the crown to
  // die inside the top clump. Inside the collider's 0.34 m half-width from
  // 0.3 m up, flutes and bend included — 0.30 at chest height.
  const GIRTH: readonly Flat[] = [
    [-0.5, 0.46],
    [0, 0.44],
    [0.3, 0.34],
    [0.9, 0.3],
    [2.2, 0.28],
    [3.4, 0.25],
    [4.6, 0.2],
    [6.0, 0.14],
    [7.9, 0.065],
  ];
  const bendAmp = 0.04 + own() * 0.05;
  const bendRate = 0.4 + own() * 0.3;
  const bendPhase = own() * Math.PI * 2;
  const bendDir = own() * Math.PI * 2;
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
    const w = bendAmp * Math.sin(h * bendRate + bendPhase) * Math.min(1, Math.max(0, h - 1.5) / 3);
    return { x: Math.cos(bendDir) * w, y: h + FOOT, z: Math.sin(bendDir) * w, r };
  };
  const SIDES = 7;
  // Shallow flutes: an old ash's bark is ridged, and a section a few per cent
  // out of round is what the bands find as ridges running up the column.
  const flute = Array.from({ length: SIDES }, () => (own() - 0.5) * 0.08);

  // The FORK: where the boughs leave the bole, a little over head height —
  // the bare bole under a broad crown is the silhouette (see the header).
  // Everything above it sways and is measured from it; nothing below does.
  const FORK = 3.7 + own() * 0.4;
  const forkAt = bole(FORK);
  const fork: V3 = [forkAt.x, forkAt.y, forkAt.z];
  // How far from the fork the crown's rim is, the distance a vertex's bend
  // is measured against: 1 there, a cantilever's curve inside it.
  const SPAN = 4.6;
  // `tilt` and `leaf` are a patch of leaf's: where across it the vertex is and
  // the patch's own phase (`boughRig`) — 0 for wood.
  const rigAt = (p: V3, phase: number, tilt = 0, leaf = 0): [number, number] =>
    boughRig(frondBend(v3dist(p, fork) / SPAN), phase, tilt, leaf);
  // Writes `rigAt` over every vertex of `data`, for a part the bough carries
  // whole: its wood.
  const rigged = (data: GeometryBuffer, phase: number): GeometryBuffer => rigVerts(data, (p) => rigAt(p, phase));
  // A part's geometry turned and moved, as a mesh's rotation and position
  // would have — so a knee or an ivy leaf can be merged rather than parented.
  const placed = (data: GeometryBuffer, x: number, y: number, z: number, ry: number, rx = 0, rz = 0): GeometryBuffer => {
    data.transform(Matrix.RotationYawPitchRoll(ry, rx, rz).multiply(Matrix.Translation(x, y, z)));
    return data;
  };

  // The bole, to a little over the fork, where the boughs bury their roots.
  const boleParts: GeometryBuffer[] = [
    loftData(
      GIRTH.filter(([h]) => h < FORK + 0.3).map(([h]) => bole(h)).concat([bole(FORK + 0.3)]),
      SIDES,
      flute,
    ),
  ];
  // Root knees: the flare breaking into four or five low spurs where the bole
  // meets the ground — the thing that says a tree GREW here rather than was
  // stood here. Under 0.4 m where they leave the collider and falling to a few
  // centimetres, so each is something a boot steps over; sunk 0.4 m under the
  // foot so a slope the tree does not know it stands on cannot lift one out.
  const knees = own() < 0.5 ? 4 : 5;
  const kneeTurn = own() * Math.PI * 2;
  for (let i = 0; i < knees; i++) {
    const a = (i / knees) * Math.PI * 2 + kneeTurn + (own() - 0.5) * 0.6;
    const end = 0.62 + own() * 0.3;
    const knee = prismData(
      [
        [0.1, -0.4],
        [0.1, 0.55],
        [0.3, 0.38],
        [0.46, 0.16],
        [end, 0.04],
        [end - 0.06, -0.4],
      ],
      [0.2, 0.2, 0.18, 0.13, 0.07, 0.07],
      // Inside the bole, and under the ground.
      { skip: [0, 5] },
    );
    boleParts.push(placed(knee, 0, FOOT, 0, a));
  }

  // The CROWN's wood, every member of it rigged, and what stands at its ends.
  const wood: GeometryBuffer[] = [];
  const ends: BoughEnd[] = [];
  // No clump's belly under this — what holds the lowest leaf where the header
  // says it is. A leaf hangs at most ~0.2 m under the belly.
  const LOWEST = 3.65 + FOOT;
  // The half-height a bough's end is given for its half-width, which holds it
  // up off `LOWEST`; its clumps have a shape of their own (`ASH_CROWN`).
  const SQUAT = 0.68;
  const addEnd = (c: V3, r: number, phase: number, stem: V3, tip: V3): void => {
    const h = r * SQUAT;
    // Lifted rather than shrunk: it keeps its size and stands higher.
    const y = Math.max(c[1], LOWEST + h * 0.85);
    ends.push({ c: [c[0], y, c[2]], r, h, phase, stem, tip });
  };
  // A round member through `pts`, `r0` at its root and `r1` at its end.
  const member = (pts: readonly V3[], r0: number, r1: number, sides: number, phase: number): void => {
    const n = pts.length - 1;
    wood.push(
      rigged(
        loftData(
          pts.map(([x, y, z], i) => ({ x, y, z, r: r0 + ((r1 - r0) * i) / n })),
          sides,
        ),
        phase,
      ),
    );
  };
  // A run from `from` out on bearing `a`, leaving at elevation `e0` and
  // easing to `e1` by its end, `len` long in `n` steps, each kinked a little —
  // an ash's branching is in straight-ish runs that turn where a shoot grew,
  // not in smooth arcs.
  const run = (from: V3, a: number, e0: number, e1: number, len: number, n: number): V3[] => {
    const pts: V3[] = [from];
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const e = e0 + (e1 - e0) * u + (own() - 0.5) * 0.18;
      const b = a + (own() - 0.5) * 0.22;
      const d = len / n;
      const p = pts[pts.length - 1];
      pts.push([p[0] + Math.sin(b) * Math.cos(e) * d, p[1] + Math.sin(e) * d, p[2] + Math.cos(b) * Math.cos(e) * d]);
    }
    return pts;
  };

  // The LEADER: on up the middle from the fork, carrying the top clumps and
  // the crown's crest. Its beat is the first; each bough below has its own.
  const leaderPhase = rigPhase(seed * 1e-9, 0.5);
  const leaderPts: V3[] = [];
  for (let h = FORK - 0.25; h < 7.9; h += 0.9) {
    const b = bole(h);
    leaderPts.push([b.x, b.y, b.z]);
  }
  {
    const b = bole(7.9);
    leaderPts.push([b.x, b.y, b.z]);
  }
  wood.push(
    rigged(
      loftData(
        leaderPts.map(([x, y, z]) => ({ x, y, z, r: bole(y - FOOT).r * 0.97 })),
        6,
      ),
      leaderPhase,
    ),
  );
  // The leader's end: the biggest, over the leader's end, its crest the top of
  // the tree (under 9.75 m with its tufts, inside `visualTop`).
  const topR = 1.45 + own() * 0.2;
  const crown = bole(8.6 - topR * SQUAT * 0.5);
  addEnd([crown.x + (own() - 0.5) * 0.4, crown.y, crown.z + (own() - 0.5) * 0.4], topR, leaderPhase, leaderPts[leaderPts.length - 2], leaderPts[leaderPts.length - 1]);

  // The BOUGHS: three or four, leaving the bole at staggered heights round
  // the fork and climbing out at forty to fifty-five degrees, each easing
  // flatter toward its end — the ash's habit. Each ends in a clump or three; most
  // throw a side branch off their first third to a clump lower and further
  // out, the skirt of the crown; and between each pair of boughs the leader
  // carries a clump of the upper crown on a twig of its own, which closes the
  // dome's shoulder. The crown is still OPEN — the clumps are separate
  // masses, and the sky and the boughs seen between them are half of what an
  // ash is.
  const limbs = own() < 0.5 ? 4 : 3;
  const limbTurn = own() * Math.PI * 2;
  const bearings: number[] = [];
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + limbTurn + (own() - 0.5) * 0.6;
    bearings.push(a);
    const phase = rigPhase(a, i + lean);
    const rootH = FORK - 0.35 + (i / limbs) * 0.7 + own() * 0.2;
    const root = bole(rootH);
    const e = 0.55 + own() * 0.2;
    const len = 3.3 + own() * 0.8;
    const pts = run([root.x, root.y, root.z], a, e + 0.2, e - 0.3, len, 4);
    member(pts, root.r * 0.62, 0.06, 6, phase);
    const tip = pts[pts.length - 1];
    addEnd([tip[0], tip[1] + 0.3, tip[2]], 1.35 + own() * 0.3, phase, pts[pts.length - 2], tip);

    if (own() < 0.9) {
      // Out of the bough's first bend, where it is still thick enough to bury
      // a branch half its girth, and out flatter than the bough.
      const base = pts[1];
      const side = a + (own() < 0.5 ? -1 : 1) * (0.55 + own() * 0.35);
      const bp = run(base, side, 0.4 + own() * 0.2, 0.0, 1.9 + own() * 0.6, 3);
      member(bp, 0.08, 0.04, 5, phase);
      const end = bp[bp.length - 1];
      addEnd([end[0], end[1] + 0.2, end[2]], 1.1 + own() * 0.3, phase, bp[bp.length - 2], end);
    }
  }
  // The shoulder: a clump between each pair of boughs, out from the leader
  // on a twig, in the upper crown.
  const sorted = [...bearings].sort((p, q) => p - q);
  for (let i = 0; i < sorted.length; i++) {
    if (own() < 0.1) continue;
    const next = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + Math.PI * 2;
    const a = (sorted[i] + next) / 2 + (own() - 0.5) * 0.4;
    const from = bole(5.3 + own() * 0.8);
    const tp = run([from.x, from.y, from.z], a, 0.5, 0.25, 1.6 + own() * 0.6, 2);
    member(tp, 0.07, 0.04, 5, leaderPhase);
    const end = tp[tp.length - 1];
    addEnd([end[0], end[1] + 0.25, end[2]], 1.2 + own() * 0.3, leaderPhase, tp[tp.length - 2], end);
  }

  // The CLUMPS, each on a twig out of its bough, and their leaf.
  const lit = newSheet();
  const shade = newSheet();
  const clumps = clumped(ends, seed, LOWEST);
  for (const { c, r, phase, from } of clumps) {
    const end: V3 = [c[0], c[1] - r * 0.05, c[2]];
    const mid: V3 = [from[0] * 0.45 + end[0] * 0.55, from[1] * 0.55 + end[1] * 0.45, from[2] * 0.45 + end[2] * 0.55];
    member([from, mid, end], 0.055, 0.02, 4, phase);
  }
  clumps.forEach((_, i) => leafClump(clumps, i, seed, detail, rigAt, lit, shade));

  const part = (name: string, data: GeometryBuffer[] | Sheet, material: typeof bark, sways: boolean, cast: Cast = "casts"): void =>
    crownPart(trunk, name, data, material, sways, cast);
  const trunk = new Part("ash-trunk", boleParts[0].merge(boleParts.slice(1)));
  trunk.position.y = -FOOT;
  trunk.material = bark;
  trunk.rotation.z = (lean - 0.5) * 0.05;
  // Leaf first: the merge keeps the order, so the depth test rejects the wood
  // behind a clump instead of shading it.
  part("ash-leaf-lit", lit, leafLit, true, "none");
  part("ash-leaf", shade, leaf, true, "none");
  part("ash-boughs", wood, bark, true);
  part("ash-shade", clumps.map((k) => clumpShade(k, detail)), bark, false, "only");

  // IVY on some of the boles — the hedgerow's own climber, and the one detail
  // on this tree at the height a player actually looks. A dark stem winding up
  // the bark with small leaves pressed flat to it, never a hand's breadth off
  // the bark. Plain matte and NOT marked, for the jungle climber's reason: a
  // leaf flat on bark has no sky behind it to glow against and may not drift
  // off the trunk it grips, and a matte colour goes into the block's palette
  // with the bark and costs nothing but its vertices.
  if (own() < 0.35) {
    const from = 0.1;
    const to = 2.6 + own() * 1.2;
    const turns = (0.8 + own() * 0.7) * (own() < 0.5 ? 1 : -1);
    const phase = own() * Math.PI * 2;
    const wind = (t: number, off: number): Ring & { th: number } => {
      const b = bole(from + (to - from) * t);
      const th = phase + turns * Math.PI * 2 * t;
      const r = b.r * 1.04 + off;
      return { x: b.x + Math.sin(th) * r, y: b.y, z: b.z + Math.cos(th) * r, r: 0, th };
    };
    const steps = 8;
    const vineParts: GeometryBuffer[] = [
      loftData(
        Array.from({ length: steps }, (_, i) => ({
          ...wind(i / (steps - 1), 0.025),
          r: 0.03 - (0.015 * i) / (steps - 1),
        })),
        4,
      ),
    ];
    const darkParts: GeometryBuffer[] = [];
    const count = 12 + Math.floor(own() * 8);
    for (let k = 0; k < count; k++) {
      const at = wind((k + 0.5 + (own() - 0.5) * 0.8) / count, 0.03);
      // Offset round the stem a little either side, so the leaves read as a
      // growth on the bark rather than beads on a string.
      const s = 0.8 + own() * 0.5;
      const ivy = prismData(
        [
          [0, 0.02 * s],
          [0.09 * s, -0.05 * s],
          [0.05 * s, -0.12 * s],
          [0, -0.17 * s],
          [-0.05 * s, -0.12 * s],
          [-0.09 * s, -0.05 * s],
        ],
        0.025,
      );
      const y = at.y + (own() - 0.5) * 0.1;
      const ry = at.th + (own() - 0.5) * 0.35;
      const rz = (own() - 0.5) * 1.6;
      const rx = -(0.15 + own() * 0.25);
      (own() < 0.3 ? vineParts : darkParts).push(placed(ivy, at.x, y, at.z, ry, rx, rz));
    }
    part("ash-ivy", vineParts, mats.get(VINE), false);
    part("ash-ivy-leaf", darkParts, mats.get(IVY), false);
  }
  return trunk;
}

/** How an ash's crown is laid. Shares are of a clump's half-width unless said otherwise. */
const ASH_CROWN = {
  /** A clump's height over its middle, and the depth of its belly: a dome on a nearly flat floor. */
  dome: 0.74,
  belly: 0.32,
  /** Patches of leaf a square metre of clump carries at full detail. */
  density: 2.1,
  /** How far out a patch lies, and how much further one may: a share of the clump's own shape. */
  skin: 0.78,
  loose: 0.2,
  /** A patch's reach from its twig to its longest leaf's point, metres. */
  reach: 0.56,
  /** How high a patch must be on its clump to stand up out of it rather than hang: a direction's height. */
  crest: 0.74,
  /**
   * What casts for a clump: how far out its points stand and its hollows lie.
   * Inside every leaf, because the sun's maps record BACK faces, and a point's
   * own back is nearer the sun than the clump is: one standing out past the
   * leaf puts the lit side of the clump in its shade.
   */
  shadePoint: 0.8,
  shadeHollow: 0.58,
  /** Clumps over this half-width, metres, cast off eighty faces, the rest off twenty. */
  shadeFine: 0.85,
  /**
   * Under this `detail` a leaf has one shoulder and every clump casts off
   * twenty faces: a fifth fewer vertices, for a screen whose leaf is a few
   * pixels and whose map has to fit in a phone.
   */
  plain: 0.7,
} as const;

/** What stands at a bough's end: the mass of leaf it carries, its last kink but one, and its tip. */
interface BoughEnd extends Billow {
  stem: V3;
  tip: V3;
}

/** One clump of an ash's leaf, and where the twig that carries it leaves the bough. */
interface Clump extends Billow {
  from: V3;
}

/**
 * The CLUMPS of an ash's crown — see `buildAshTree`. Each bough's end keeps
 * one over its tip and throws one to three smaller ones off to the sides, on
 * twigs of their own and with sky between. A stream per bough's end, so nothing
 * of the tree's own is drawn for them. None hangs its leaf under `lowest`.
 */
function clumped(ends: readonly BoughEnd[], seed: number, lowest: number): Clump[] {
  const out: Clump[] = [];
  const clump = (c: V3, r: number, phase: number, from: V3): void => {
    out.push({ c, r, h: r * ASH_CROWN.dome, phase, from });
  };
  ends.forEach((k, i) => {
    const rnd = mulberry32((seed ^ 0x71c3a95d) + i * 6151);
    const r0 = k.r * (0.7 + rnd() * 0.08);
    // From a little back down the bough, so the twig is out of it and not
    // stood on the end of it.
    clump([k.c[0], k.c[1] + k.r * 0.1, k.c[2]], r0, k.phase, v3add(k.tip, v3add(k.stem, k.tip, -1), 0.2));
    // The leader's go all round it. A bough's go round the crown's outside,
    // never back in toward the leader, where nothing would see them.
    const leader = i === 0;
    const n = leader ? 3 : k.r > 1.32 ? 2 : 1;
    const away = Math.atan2(k.c[2], k.c[0]);
    for (let j = 0; j < n; j++) {
      const across = n === 1 ? (rnd() < 0.5 ? -0.32 : 0.32) : j / (n - 1) - 0.5;
      const a = leader ? ((j + rnd() * 0.4) / n) * Math.PI * 2 + k.phase : away + across * 2.9 + (rnd() - 0.5) * 0.5;
      const r = k.r * (0.54 + rnd() * 0.14);
      const off = r0 * 0.72 + r * (0.62 + rnd() * 0.2);
      const y = k.c[1] + k.r * (leader ? -0.42 + rnd() * 0.2 : -0.4 + rnd() * 0.62);
      const floor = lowest + r * ASH_CROWN.belly + 0.12;
      clump([k.c[0] + Math.cos(a) * off, Math.max(y, floor), k.c[2] + Math.sin(a) * off], r, k.phase, k.stem);
    }
  });
  return out;
}

/** The point of clump `k` in direction `u`, `s` of the way out to its surface. */
function onClump(k: Billow, u: Readonly<V3>, s: number): V3 {
  const up = u[1] < 0 ? k.r * ASH_CROWN.belly : k.h;
  return [k.c[0] + u[0] * k.r * s, k.c[1] + u[1] * up * s, k.c[2] + u[2] * k.r * s];
}

/**
 * What CASTS for a clump (`shadowOnly`): a closed ball of points and hollows
 * inside its leaf, so its shadow is a clump's with a leaf's edge.
 */
function clumpShade(k: Billow, detail: number): GeometryBuffer {
  const { pts, faces } = geodesic(k.r > ASH_CROWN.shadeFine && detail >= ASH_CROWN.plain ? 1 : 0);
  const p: number[] = [];
  const n: number[] = [];
  pts.forEach((u, i) => {
    // The icosahedron's own twelve corners are its points.
    p.push(...onClump(k, u as unknown as V3, i < 12 ? ASH_CROWN.shadePoint : ASH_CROWN.shadeHollow));
    n.push(u[0], u[1], u[2]);
  });
  const indices: number[] = [];
  for (const [a, b, c] of faces) tri(indices, p, a, b, c, n.slice(a * 3, a * 3 + 3));
  return new GeometryBuffer({ positions: p, normals: n, indices, uvs: new Array<number>(pts.length * 2).fill(0) });
}

/**
 * Lays the leaf of clump `ci` into `lit` and `shade` — see `buildAshTree`,
 * which argues the construction. Everything is drawn from the clump's own
 * stream, and each patch from one of its own off that, so no patch re-cuts
 * the next.
 */
function leafClump(
  clumps: readonly Billow[],
  ci: number,
  seed: number,
  detail: number,
  rigAt: (p: V3, phase: number, tilt?: number, leaf?: number) => [number, number],
  lit: Sheet,
  shade: Sheet,
): void {
  const k = clumps[ci];
  const rnd = mulberry32((seed ^ 0x2d9e61c7) + ci * 7919);
  // Four knuckles, so no two clumps are the one dome.
  const knuckles = Array.from({ length: 4 }, () => ({
    d: v3unit([rnd() - 0.5, rnd() * 0.6 - 0.1, rnd() - 0.5]),
    k: 0.1 + rnd() * 0.16,
  }));
  const swell = (u: V3): number => {
    let f = 0.93;
    for (const { d, k: amp } of knuckles) f += amp * Math.max(0, u[0] * d[0] + u[1] * d[1] + u[2] * d[2]) ** 4;
    return f;
  };
  // Is `p` deep in clump `o`, where no leaf can be seen past its own.
  const inside = (o: Billow, p: V3): boolean => {
    const dx = (p[0] - o.c[0]) / o.r;
    const dy = (p[1] - o.c[1]) / (p[1] < o.c[1] ? o.r * ASH_CROWN.belly : o.h);
    const dz = (p[2] - o.c[2]) / o.r;
    return dx * dx + dy * dy + dz * dz < 0.6;
  };
  // How much of the light the clump is in: the crown's top storey most, its
  // skirt least.
  const heights = clumps.map((o) => o.c[1]);
  const baseY = Math.min(...heights);
  const storey = (k.c[1] - baseY) / (Math.max(...heights) - baseY || 1);

  const turn = rnd() * Math.PI * 2;
  clumpLining(shade, k, turn, rnd, (q) => rigAt(q, k.phase));
  // Sown on a Fibonacci spiral from the crest down, so the patches cover the
  // clump evenly: as many as its area wants at full detail and a share of that
  // below it, each grown to cover the gaps, and smaller on a smaller clump.
  const area = (4 * Math.PI * (k.r * k.r + k.r * k.h + k.r * k.r * ASH_CROWN.belly)) / 3;
  const full = Math.round(area * ASH_CROWN.density) + 3;
  const n = Math.max(7, Math.round(full * detail));
  const size =
    ASH_CROWN.reach * Math.min(CONFIG.graphics.foliage.maxGrow, Math.sqrt(full / n)) * Math.min(1, 0.72 + 0.3 * k.r);
  for (let j = 0; j < n; j++) {
    const y = 1 - (2 * (j + 0.5)) / n;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const th = j * 2.39996 + turn + (rnd() - 0.5) * 0.6;
    const u = v3unit([Math.cos(th) * ring, y + (rnd() - 0.5) * 0.16, Math.sin(th) * ring]);
    const own = mulberry32(Math.floor(rnd() * 4294967296));
    const belly = u[1] < 0;
    const crest = u[1] > ASH_CROWN.crest;
    const bulge = swell(u);
    // Laid closest on top, where one standing off is seen edge on with the sky
    // under it.
    const p = onClump(k, u, (ASH_CROWN.skin + (u[1] > 0.3 ? own() * 0.3 - 0.2 : own()) * ASH_CROWN.loose) * bulge);
    if (clumps.some((o, oi) => oi !== ci && inside(o, p))) continue;
    const L = size * (0.82 + own() * 0.36) * (u[1] < -0.35 ? 1.12 : 1);
    // Which way it reaches: out from the clump's middle, and STANDING on the
    // crest, HANGING off the shoulder, or running out nearly level under the
    // belly. Never level on top: a patch lying there is a line from the ground.
    const bearing = Math.atan2(u[2], u[0]) + (own() - 0.5) * 0.8;
    const e = (crest ? 0.95 : belly ? -0.85 - 0.6 * u[1] : -0.85 + 0.35 * u[1]) + (own() - 0.5) * 0.35;
    const d: V3 = [Math.cos(bearing) * Math.cos(e), Math.sin(e), Math.sin(bearing) * Math.cos(e)];
    const out = v3unit([u[0] / k.r, u[1] / (belly ? k.r * ASH_CROWN.belly * 1.6 : k.h), u[2] / k.r]);
    // The way it faces: as near the clump's own way out as a sheet reaching
    // along `d` can, and any way at all where that is along it.
    let m = v3add(out, d, -(out[0] * d[0] + out[1] * d[1] + out[2] * d[2]));
    if (Math.hypot(m[0], m[1], m[2]) < 0.2) m = v3cross(d, [-Math.sin(bearing), 0, Math.cos(bearing)]);
    // The normal its one tone is lit by, which is the CLUMP's: its way out
    // there, a little of the whole crown's, and a little the patch's own, or
    // two neighbours in one band are one shape. The belly's is turned toward
    // the sides, or all of it is one black.
    const stray = belly ? 0.6 : 0.36;
    const face = v3unit([
      out[0] * 0.8 + p[0] * 0.07 + (own() - 0.5) * 0.36,
      out[1] * (belly ? 0.55 : 0.8) + 0.1 + (own() - 0.5) * stray,
      out[2] * 0.8 + p[2] * 0.07 + (own() - 0.5) * 0.36,
    ]);
    const light = out[1] * 0.7 + storey * 0.4 + (bulge - 1) * 1.2 + (own() - 0.5) * 0.36;
    // The patch's own phase, hashed from where it is rather than drawn.
    const leaf = rigPhase(p[0] * 3.7 + p[2] * 1.3, p[1] + ci);
    leafPatch(
      light > 0.5 ? lit : shade,
      // Rooted back from where it was sown, so it lies over it, and one that
      // stands up has its foot in the clump.
      v3add(p, d, -L * (crest ? 0.62 : 0.45)),
      v3unit(m),
      d,
      face,
      L,
      detail < ASH_CROWN.plain,
      own,
      (q, tilt) => rigAt(q, k.phase, tilt, leaf),
    );
  }
}

/**
 * A clump's LINING: an umbrella of leaf inside it, following its dome. It
 * is what a gap between two patches shows rather than the sky on the far side —
 * and what stands behind the patches along the clump's own skyline, which are
 * seen edge on and would be leaves afloat over it.
 */
function clumpLining(into: Sheet, k: Billow, turn: number, rnd: () => number, rig: (q: V3) => [number, number]): void {
  // One tone, as a patch is, by the side of the crown the clump is on: shaded
  // round, it is a ball in there.
  const face: V3 = [k.c[0] * 0.5, -0.6, k.c[2] * 0.5];
  const at = (a: number, s: number, y: number): number => {
    const q: V3 = [k.c[0] + Math.cos(a) * k.r * s, k.c[1] + y * k.r, k.c[2] + Math.sin(a) * k.r * s];
    return sheetVert(into, q, face, rig(q));
  };
  const POINTS = 6;
  const w = Math.PI / POINTS;
  const hub = at(0, 0, 0.6);
  // Its shoulder, and the notch in its rim, at each side of every point.
  const shoulder = Array.from({ length: POINTS }, (_, i) => at(turn + i * 2 * w, 0.5, 0.45));
  const notch = Array.from({ length: POINTS }, (_, i) => at(turn + i * 2 * w, 0.62, -0.02));
  for (let i = 0; i < POINTS; i++) {
    const next = (i + 1) % POINTS;
    const a = turn + (i * 2 + 1) * w;
    const point = [at(a - w * 0.55, 0.7, 0), at(a, 0.74 + rnd() * 0.08, -0.08), at(a + w * 0.55, 0.7, 0)];
    fan(into, hub, [shoulder[i], shoulder[next]]);
    fan(into, shoulder[i], [notch[i], ...point, notch[next], shoulder[next]]);
  }
}

/**
 * One PATCH of an ash's leaf (`buildAshTree`): the end of a twig rooted at
 * `p`, facing `m` and reaching along `d`, `L` from its root to its longest
 * leaf's point. Five or six leaves side by side, each a shoulder, a point and
 * a shoulder and no two of a length, cut apart halfway to the twig: evenly
 * cut they are one big palmate leaf and the tree a sycamore. It droops away
 * from its root and its points lift a little off the patch below, a step in
 * depth the ink draws.
 *
 * It is one tone — `face` is every vertex's normal — and one open sheet, drawn
 * from both sides (`CelMaterialFactory.getLeaf`). A `plain` one's leaves have the
 * one shoulder (`ASH_CROWN.plain`). `rig` takes how far across the patch a
 * vertex is, its widest leaf's point inside the 1 `boughRig` holds, so it turns
 * whole on its twig.
 */
function leafPatch(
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
  const droop = 0.22 + rnd() * 0.2;
  // A point of the patch, in reaches: across it, along it, and off its face.
  const at = (x: number, y: number, h = 0): number => {
    const q = v3add(v3add(v3add(p, side, x * L), d, y * L), m, (h - droop * (x * x + y * y)) * L);
    return sheetVert(into, q, face, rig(q, x * 0.8));
  };
  const root = at(0, 0);
  const leaves = 5 + Math.floor(rnd() * 2);
  const spread = 1.35 + rnd() * 0.25;
  const w = spread / leaves;
  const rim: number[] = [at(-0.42, -0.02)];
  for (let i = 0; i < leaves; i++) {
    const a = -spread + 2 * w * (i + 0.5) + (rnd() - 0.5) * w * 0.8;
    const l = (0.74 + rnd() * 0.4) * (1 - 0.14 * Math.abs(a));
    const lift = 0.05 + rnd() * 0.12;
    const put = (b: number, k: number, h: number): number => at(Math.sin(b) * k * 1.08, Math.cos(b) * k, h);
    rim.push(put(a - w * 0.7, l * 0.76, lift * 0.5), put(a + (rnd() - 0.5) * w * 0.7, l, lift));
    if (!plain) rim.push(put(a + w * 0.7, l * 0.76, lift * 0.5));
    if (i + 1 < leaves) rim.push(put(a + w, 0.4 + rnd() * 0.16, 0));
  }
  rim.push(at(0.42, -0.02));
  fan(into, root, rim);
}

/** A fan from `hub` along `rim`: an open sheet, whose winding nothing reads (`CelRecipe.twoSided`). */
function fan(into: Sheet, hub: number, rim: readonly number[]): void {
  for (let i = 0; i + 1 < rim.length; i++) into.indices.push(hub, rim[i], rim[i + 1]);
}
