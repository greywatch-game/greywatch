/**
 * props/maple.ts — The temple valley's three: buildMaple, buildLeafLitter and
 * buildBamboo. Part of the scatter set: follows the contract in `./index.ts`.
 */
import { GeometryBuffer } from "../../geometry/buffer";
import { createBox, createCylinder } from "../../geometry/primitives";
import { Matrix } from "../../math";
import { CONFIG } from "../../config";
import type { CelMaterialFactory } from "../../shaders/CelShader";
import { Part } from "../parts";
import { mulberry32 } from "../rng";
import { boughRig, frondBend, marksSway, rigPhase } from "../sway";
import {
  type BoughEnd,
  type Clump,
  type CrownSpec,
  clumpShade,
  crownPart,
  fan,
  leafClump,
  rigVerts,
} from "./crown";
import {
  type Flat,
  loftData,
  newSheet,
  prismData,
  type Ring,
  type Sheet,
  sheetVert,
  type V3,
  v3add,
  v3cross,
  v3dist,
  v3unit,
} from "./geometry";

// The temple valley's three, and every one is set against the MAPLE rather
// than against the other trees in this set: Kurenai is a valley where the
// red is the point, so the bark is dark enough to draw every crown on a
// stroke, the bamboo is the one cool green for a hundred metres, and what lies
// on the ground is the crown's own colour gone a shade browner.
const MAPLE_BARK = "#3b2d26";
/**
 * Four crowns, each a SHADE and a LIT tone: crimson, scarlet, flame and a
 * deep oxblood. One valley's maples do not turn together, and a hillside of
 * them in a single red reads as a flat colour rather than as trees — so each
 * tree draws one of these. Four is the budget rather than a taste: a merged
 * block carries a draw per material, and eight tones is eight draws a block.
 */
const MAPLE_CROWNS: readonly [string, string][] = [
  ["#7c1912", "#ab2018"],
  ["#8f2314", "#bd331b"],
  ["#993a12", "#c9571d"],
  ["#6e1916", "#9a1d1b"],
];
/** What the maples have dropped — the crowns' tones, browned and dulled. */
const FALLEN = ["#8e2a1b", "#b33c20", "#c9602a", "#6f2a1d"];
const BAMBOO_CULM = "#71803e";
const BAMBOO_OLD = "#8f8b4c";
const BAMBOO_LEAF = "#4b682b";
const BAMBOO_LEAF_LIT = "#789441";

/**
 * Takes from the shared scatter stream exactly what the crown of slabs this
 * tree replaced took — a number that VARIED with the tree, so it is replayed
 * rather than stated, the ash's `ASH_SHARED_DRAWS` being the same promise for
 * a crown that took a fixed count. The stream draws each tree's yaw and the
 * next tree's spot straight after `buildMaple` returns, so a draw more or
 * fewer here would move every prop on Kurenai and re-roll the collision bake.
 *
 * Returns the three it still spends, as the old tree did: two for the lean
 * and one for which crown it wears, so every maple keeps the colour it had.
 */
export function mapleSharedDraws(rng: () => number): [number, number, number] {
  const lz = rng();
  const lx = rng();
  const crown = rng();
  const limbs = 3 + Math.floor(rng() * 2);
  rng();
  for (let i = 0; i < limbs * 3; i++) rng();
  const clumps = 30 + Math.floor(rng() * 8);
  for (let i = 0; i < clumps; i++) {
    const t = Math.pow(rng(), 1.25);
    const reach = 3.4 * (1 - 0.8 * t * t) * Math.sqrt(rng());
    for (let k = 0; k < 6; k++) rng();
    if (!(t > 0.45) && reach > 2.2) rng();
    rng();
  }
  return [lz, lx, crown];
}

/**
 * Which of `MAPLE_CROWNS` the maple built off `rng` wears, read without
 * building it — what `world/scatterVariants.ts` shares a kind's variants out
 * by, so each crown gets its four.
 */
export function mapleCrownOf(rng: () => number): number {
  return crownOf(mapleSharedDraws(rng)[2]);
}

/** The crown a maple's third shared draw picks. */
function crownOf(pick: number): number {
  return Math.floor(pick * MAPLE_CROWNS.length);
}

/**
 * Japanese maple (Acer palmatum): a short, dark, sinewy bole on a spread of
 * surface roots, forking a little over head height into three or four limbs
 * that climb steeply out of the fork and then level off, each throwing a
 * drooping branch to the skirt and a climbing one to the shoulder, and a
 * leader up the middle — and on the ends of them a broad, LAYERED crown of
 * flat pads of leaf, a tier at the skirt, a tier at the shoulder and a cap,
 * with sky and limbs between them. Wider than it is tall, as a garden maple
 * is: the tree the whole map is named for and the one the reference frame
 * (`reference-media/new-map.jpg`) is made of.
 *
 * What the reference draws is LEAVES: drifts of red with a hand-shaped leaf at
 * every edge, scarlet where the sun is on them and a deep crimson behind. So it
 * is the ash's crown (`buildAshTree`, which argues the construction): clumps
 * with nothing solid in them, each patch of leaf ONE tone lit off its clump
 * (`leafClump`, `CelMaterialFactory.getLeaf`), and a closed shape inside each
 * that casts for it and is in no picture (`clumpShade`). Three things make it a
 * MAPLE rather than an ash in red:
 *
 * - **The leaf is a HAND** (`hand`), and every patch is one of them. That is
 *   the one shape anyone recognises a maple by, and at a crown's edge it is
 *   drawn against the sky leaf by leaf.
 * - **The crown is SEEN THROUGH.** Its clumps have no lining
 *   (`MAPLE_CROWN.lining`): a plain shape behind leaves this open is a plate
 *   with hands stuck on it. What a gap shows is the limbs, the leaf of the next
 *   tier and the sky, so every limb and twig runs out thin.
 * - **The crown is TIERED** (`tiered`): flat pads — half as deep as they are
 *   wide — at the ends of limbs that level off, stepped up and down along them,
 *   the skirt's hung low and far out on drooping branches. A palmatum carries
 *   its leaf in layers along horizontal sprays, and that layering is its
 *   silhouette from across the valley, where no leaf can be told apart.
 *
 * **The whole crown is RIGGED on the ash's `bough` layer** and for its
 * reasons: it bends from the fork, every leaf rustles whole on its stalk, and
 * the limbs sway with the leaf they carry (`world/sway.ts`).
 *
 * Four things about the shape are load-bearing:
 *
 * - **The bole stays inside the collider's 0.23 m half-width** from 0.25 m
 *   up to a little short of the fork, lean and bend included, so the column a
 *   round stops on is the column you see. The surface roots are what is
 *   outside it, under 0.3 m where they leave the box and falling to a few
 *   centimetres — a thing a boot steps over. Above the fork the limbs leave
 *   the box over every head.
 * - **The lowest leaf is at ~2.7 m at scale 1**, clear of the 1.7 m hit sphere
 *   at the 0.9 the margin's maples are sown at. A clump's belly is held over
 *   `LOWEST` where it is placed, not hoped for. The collider is the bole only
 *   (see `PROP_BODIES`), so everything above is leaf a round passes through.
 * - **The top leaf is under 7 m**, inside `PROP_BODIES.maple.visualTop` (7.2),
 *   which is frozen: the burial test every prop runs reads it.
 * - **It takes from the shared stream exactly what `mapleSharedDraws` does**, so
 *   nothing here can move a prop on Kurenai or its collision bake. Everything
 *   structural is a stream of the tree's own, the clumps one per limb's end and
 *   the leaf one per clump, so the foliage setting (`detail`) lays fewer,
 *   bigger leaves without moving a limb.
 *
 * Budgeted as DRESSING, a busy one: a few hundred stand in a valley 240 m
 * across. Twenty vertices a leaf, about six hundred leaves a tree at full
 * detail — ~15 k vertices a tree, ~6.5 k at a phone's rung, and a triangle is
 * laid once for both its sides. Built from parts (`world/parts.ts`), merged to
 * five: the bole, the limbs, the two leaf sheets and what casts for them. The
 * limbs are matte and go into the block's palette, but being RIGGED they are a
 * merge group of their own.
 */
export function buildMaple(
  mats: CelMaterialFactory,
  rng: () => number,
  _sub: () => number = rng,
  detail = 1,
): Part {
  const [lz, lx, pick] = mapleSharedDraws(rng);
  const crown = crownOf(pick);
  const [shadeHex, litHex] = MAPLE_CROWNS[crown];
  const bark = mats.get(MAPLE_BARK);
  const leafMat = (hex: string) => mats.getLeaf(hex, CONFIG.graphics.translucency.maple);
  const seed = Math.floor(lz * 4294967296);
  const own = mulberry32(seed ^ 0x3ac3e1d5);

  // Everything is in the trunk's own frame, whose origin is the FOOT.
  // The FORK: a little over head height, where the bole stops being one stem.
  const FORK = 2.4 + own() * 0.3;
  // The bole's girth, as [height above the foot, radius]: a flare into the
  // roots and a column tapering to the fork, inside the collider's 0.23 m
  // half-width from 0.25 m up with the lean and the bend added.
  const GIRTH: readonly Flat[] = [
    [-0.4, 0.3],
    [0, 0.27],
    [0.25, 0.212],
    [0.8, 0.2],
    [1.6, 0.188],
    [FORK, 0.172],
    [FORK + 0.7, 0.12],
  ];
  // A maple's bole wanders where an ash's stands: a slow S, held off below
  // chest height so the collider still holds it, and spent above.
  const bendAmp = 0.04 + own() * 0.04;
  const bendRate = 1.2 + own() * 0.6;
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
    const w = bendAmp * Math.sin(h * bendRate + bendPhase) * Math.min(1, Math.max(0, h - 1.9) / 1.2);
    return { x: Math.cos(bendDir) * w, y: h, z: Math.sin(bendDir) * w, r };
  };
  const SIDES = 7;
  // Sinewy rather than ridged: an old maple's trunk is smooth bark over
  // muscle, a section a few per cent out of round held the whole height.
  const flute = Array.from({ length: SIDES }, () => (own() - 0.5) * 0.1);

  const forkAt = bole(FORK);
  const fork: V3 = [forkAt.x, forkAt.y, forkAt.z];
  // How far from the fork the crown's rim is — the distance a vertex's bend
  // is measured against (`buildAshTree`).
  const SPAN = 4.2;
  const rigAt = (p: V3, phase: number, tilt = 0, leaf = 0): [number, number] =>
    boughRig(frondBend(v3dist(p, fork) / SPAN), phase, tilt, leaf);
  const rigged = (data: GeometryBuffer, phase: number): GeometryBuffer => rigVerts(data, (p) => rigAt(p, phase));

  // The bole, to a little over the fork, where the limbs bury their roots.
  const boleParts: GeometryBuffer[] = [
    loftData(
      GIRTH.filter(([h]) => h < FORK + 0.4).map(([h]) => bole(h)).concat([bole(FORK + 0.4)]),
      SIDES,
      flute,
    ),
  ];
  // The surface roots — the spread a garden maple is prized for, five or six
  // long low spurs leaving the flare and running out over the ground. Under
  // 0.3 m where they leave the collider and falling to a few centimetres, sunk
  // 0.4 m under the foot so a slope the tree does not know it stands on cannot
  // lift one out.
  const roots = own() < 0.5 ? 5 : 6;
  const rootTurn = own() * Math.PI * 2;
  for (let i = 0; i < roots; i++) {
    const a = (i / roots) * Math.PI * 2 + rootTurn + (own() - 0.5) * 0.5;
    const end = 0.7 + own() * 0.45;
    const root = prismData(
      [
        [0.08, -0.4],
        [0.08, 0.36],
        [0.24, 0.2],
        [0.48, 0.09],
        [end, 0.02],
        [end - 0.06, -0.4],
      ],
      [0.17, 0.17, 0.14, 0.1, 0.05, 0.05],
      // Inside the bole, and under the ground.
      { skip: [0, 5] },
    );
    root.transform(Matrix.RotationY(a));
    boleParts.push(root);
  }

  // The CROWN: its wood, every member rigged, and what stands at its ends.
  const wood: GeometryBuffer[] = [];
  const ends: BoughEnd[] = [];
  // No clump's belly under this — what holds the lowest leaf where the
  // header says it is.
  const LOWEST = 2.85;
  // The half-height a limb's end is given for its half-width, which holds it off
  // `LOWEST` and the ceiling; its clumps have a shape of their own (`MAPLE_CROWN`).
  const SQUAT = 0.52;
  const addEnd = (c: V3, r: number, phase: number, stem: V3, tip: V3): void => {
    const h = r * SQUAT;
    // Lifted rather than shrunk, and held under the crown's ceiling the same
    // way: it keeps its size.
    const y = Math.min(Math.max(c[1], LOWEST + h * 0.8), 6.35 - h * 1.1);
    ends.push({ c: [c[0], y, c[2]], r, h, phase, stem, tip });
  };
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
  // A limb from `from` out on bearing `a`, leaving at elevation `e0` and
  // easing to `e1` by its end, `len` long in `n` steps — and SINUOUS, its
  // bearing swinging through a slow wave of its own rather than kinking where
  // a shoot grew, which is the difference between a maple's limb and an
  // ash's.
  const run = (from: V3, a: number, e0: number, e1: number, len: number, n: number): V3[] => {
    const pts: V3[] = [from];
    const wave = (own() - 0.5) * 0.8;
    const wavePhase = own() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const e = e0 + (e1 - e0) * u + (own() - 0.5) * 0.1;
      const b = a + wave * Math.sin(u * Math.PI * 1.6 + wavePhase) + (own() - 0.5) * 0.1;
      const d = len / n;
      const p = pts[pts.length - 1];
      pts.push([p[0] + Math.sin(b) * Math.cos(e) * d, p[1] + Math.sin(e) * d, p[2] + Math.cos(b) * Math.cos(e) * d]);
    }
    return pts;
  };

  // The LEADER: up the middle from the fork to the CAP, the crown's top. It leans a little, as a maple's crown is never quite centred.
  const leaderPhase = rigPhase(seed * 1e-9, 0.5);
  {
    const lead = run(fork, own() * Math.PI * 2, 1.35, 1.0, 2.2 + own() * 0.4, 4);
    member(lead, forkAt.r * 0.75, 0.022, 6, leaderPhase);
    const tip = lead[lead.length - 1];
    addEnd([tip[0], tip[1] + 0.35, tip[2]], 1.4 + own() * 0.2, leaderPhase, lead[lead.length - 2], tip);
    // And the MIDDLE of the crown: leaf off the leader's first bend, out over
    // the fork on a short spur, that closes the hole the limbs leave in the
    // dome.
    const spur = run(lead[1], own() * Math.PI * 2, 0.6, 0.3, 0.9 + own() * 0.3, 2);
    member(spur, 0.06, 0.018, 5, leaderPhase);
    const end = spur[spur.length - 1];
    addEnd([end[0], end[1] + 0.1, end[2]], 1.15 + own() * 0.2, leaderPhase, spur[spur.length - 2], end);
  }

  // The LIMBS: three or four out of the fork at staggered heights, climbing
  // steeply and levelling off — the vase a palmatum grows into. Each ends in
  // leaf of the middle tier; most throw a branch off their first bend
  // that droops out to the SKIRT, the low, wide tier that is the maple's
  // silhouette, and many a second off their shoulder that climbs to leaf
  // between the middle tier and the cap. Sky between all of them.
  const limbs = own() < 0.5 ? 4 : 3;
  const limbTurn = own() * Math.PI * 2;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + limbTurn + (own() - 0.5) * 0.6;
    const phase = rigPhase(a, i + lz);
    const root = bole(FORK - 0.15 + (i / limbs) * 0.45);
    const len = 2.8 + own() * 0.6;
    const pts = run([root.x, root.y, root.z], a, 0.85 + own() * 0.15, 0.02 + own() * 0.15, len, 5);
    member(pts, root.r * 0.72, 0.022, 6, phase);
    const tip = pts[pts.length - 1];
    addEnd([tip[0], tip[1] + 0.15, tip[2]], 1.25 + own() * 0.25, phase, pts[pts.length - 2], tip);

    if (own() < 0.85) {
      // To the skirt: out of the limb's first bend, flatter than it, and
      // drooping to its end — a palmatum's tips hang.
      const base = pts[2];
      const side = a + (own() < 0.5 ? -1 : 1) * (0.5 + own() * 0.4);
      const bp = run(base, side, 0.15 + own() * 0.15, -0.35, 2.0 + own() * 0.5, 4);
      member(bp, 0.07, 0.018, 5, phase);
      const end = bp[bp.length - 1];
      addEnd([end[0], end[1] + 0.12, end[2]], 1.1 + own() * 0.2, phase, bp[bp.length - 2], end);
    }
    if (own() < 0.7) {
      // To the shoulder: off the limb's last bend, climbing back in toward
      // the cap.
      const base = pts[3];
      const side = a + (own() < 0.5 ? -1 : 1) * (0.35 + own() * 0.3);
      const sp = run(base, side, 0.9, 0.5, 1.3 + own() * 0.4, 3);
      member(sp, 0.055, 0.016, 5, phase);
      const end = sp[sp.length - 1];
      addEnd([end[0], end[1] + 0.15, end[2]], 1.1 + own() * 0.2, phase, sp[sp.length - 2], end);
    }
  }

  // The CLUMPS, each on a twig out of its limb, and their leaf.
  const lit = newSheet();
  const shade = newSheet();
  const clumps = tiered(ends, seed, LOWEST);
  for (const { c, r, phase, from } of clumps) {
    const end: V3 = [c[0], c[1] - r * 0.02, c[2]];
    const mid: V3 = [from[0] * 0.45 + end[0] * 0.55, from[1] * 0.55 + end[1] * 0.45, from[2] * 0.45 + end[2] * 0.55];
    member([from, mid, end], 0.045, 0.016, 4, phase);
  }
  clumps.forEach((_, i) => leafClump(MAPLE_CROWN, clumps, i, seed, detail, rigAt, lit, shade));

  const trunk = new Part("maple-trunk", boleParts[0].merge(boleParts.slice(1)));
  trunk.material = bark;
  // A garden tree leans, but its collider does not, so not by much.
  trunk.rotation.z = (lz - 0.5) * 0.04;
  trunk.rotation.x = (lx - 0.5) * 0.03;
  // Leaf first: the merge keeps the order, so the depth test rejects the wood
  // behind a clump instead of shading it.
  crownPart(trunk, "maple-leaf-lit", lit, leafMat(litHex), true, "none");
  crownPart(trunk, "maple-leaf", shade, leafMat(shadeHex), true, "none");
  crownPart(trunk, "maple-limbs", wood, bark, true);
  crownPart(trunk, "maple-shade", clumps.map((k) => clumpShade(MAPLE_CROWN, k, detail)), bark, false, "only");
  return trunk;
}

/**
 * How a maple's crown is laid (`CrownSpec`): flat PADS of small leaves pointing
 * every way out of them, and no lining — a maple's leaf is thin and open, and
 * the sky between its hands is what draws them.
 */
const MAPLE_CROWN: CrownSpec = {
  dome: 0.5,
  belly: 0.2,
  density: 3.6,
  skin: 0.8,
  loose: 0.24,
  reach: 0.42,
  crest: 0.8,
  splay: 1.7,
  lining: null,
  shade: { point: 0.9, hollow: 0.4, fine: 0 },
  patch: hand,
};

/**
 * The CLUMPS of a maple's crown — see `buildMaple`. Each limb's end keeps one
 * over its tip and throws a pair either side of its heading, as a maple's
 * shoots leave in pairs, one stepped up and one down, so that a limb carries a
 * drift of leaf rather than a disc; the first end, the leader's, has three all
 * round it and lower. A stream per end, so nothing of the tree's own is drawn
 * for them. None hangs its leaf under `lowest`.
 */
function tiered(ends: readonly BoughEnd[], seed: number, lowest: number): Clump[] {
  const out: Clump[] = [];
  const clump = (c: V3, r: number, phase: number, from: V3): void => {
    const floor = lowest + r * MAPLE_CROWN.belly + 0.1;
    out.push({ c: [c[0], Math.max(c[1], floor), c[2]], r, h: r * MAPLE_CROWN.dome, phase, from });
  };
  ends.forEach((k, i) => {
    const rnd = mulberry32((seed ^ 0x4b1d93c7) + i * 6151);
    const r0 = k.r * (0.66 + rnd() * 0.1);
    // From a little back down the limb, so the twig is out of it and not stood
    // on the end of it.
    clump([k.c[0], k.c[1] + k.r * 0.06, k.c[2]], r0, k.phase, v3add(k.tip, v3add(k.stem, k.tip, -1), 0.2));
    const heading = Math.atan2(k.tip[2] - k.stem[2], k.tip[0] - k.stem[0]);
    const up = rnd() < 0.5 ? 1 : -1;
    const leader = i === 0;
    const n = leader ? 3 : 2;
    for (let j = 0; j < n; j++) {
      const a = leader ? ((j + rnd() * 0.4) / n) * Math.PI * 2 + k.phase : heading + (j ? -1 : 1) * (1.0 + rnd() * 0.6);
      const r = k.r * (0.48 + rnd() * 0.14);
      const off = r0 * 0.75 + r * (0.6 + rnd() * 0.25);
      const y = k.c[1] + k.r * (leader ? -0.34 : j ? up * 0.24 : -up * 0.24) + (rnd() - 0.5) * 0.16;
      clump([k.c[0] + Math.cos(a) * off, y, k.c[2] + Math.sin(a) * off], r, k.phase, k.stem);
    }
  });
  return out;
}

/**
 * The lobes of a Japanese maple's leaf, as [bearing off its midrib, length as a
 * share of its reach]: three long ones and a short pair swept back either side
 * of the stalk, which leaves a gap there — a HAND, not a star.
 */
const LOBES: readonly Flat[] = [
  [-1.62, 0.6],
  [-0.8, 0.9],
  [0, 1],
  [0.8, 0.9],
  [1.62, 0.6],
];

/**
 * One leaf of a Japanese maple (`buildMaple`), a patch of its own (`LeafPatch`):
 * a HAND of five lobes cut most of the way to the stalk, each broadest past its
 * middle and pointed — a lobe that runs straight from its notch to its tip is a
 * spike, and a pad of them a sea urchin. A `plain` one's lobes have the one
 * shoulder. It cups at the stalk and its tips droop, so it stands off the leaf
 * behind it by a step in depth the ink draws.
 */
function hand(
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
  const droop = 0.14 + rnd() * 0.22;
  const turn = (rnd() - 0.5) * 0.6;
  // A tone a little off its clump's, or two hands side by side are one plate.
  const tone = v3unit([face[0] + (rnd() - 0.5) * 0.6, face[1] + (rnd() - 0.5) * 0.6, face[2] + (rnd() - 0.5) * 0.6]);
  const at = (a: number, k: number, h: number): number => {
    const x = Math.sin(turn + a) * k;
    const y = Math.cos(turn + a) * k;
    const q = v3add(v3add(v3add(p, side, x * L), d, y * L), m, (h - droop * k * k) * L);
    return sheetVert(into, q, tone, rig(q, x * 0.8));
  };
  const hub = at(0, 0, 0);
  const rim: number[] = [];
  LOBES.forEach(([a0, l0], i) => {
    const a = a0 + (rnd() - 0.5) * 0.18;
    const l = l0 * (0.88 + rnd() * 0.26);
    rim.push(at(a - 0.24, l * 0.6, 0.02), at(a, l, 0));
    if (!plain) rim.push(at(a + 0.24, l * 0.6, 0.02));
    // The notch to the next lobe; after the last is the gap the stalk enters by.
    if (i + 1 < LOBES.length) rim.push(at((a0 + LOBES[i + 1][0]) / 2, 0.3 + rnd() * 0.06, 0.05));
  });
  fan(into, hub, rim);
}

/**
 * Fallen leaves: a drift of red chips lying flat on the ground under the
 * maples, the other half of the reference frame's red. Non-blocking, casts
 * nothing (a 3 cm chip in the sun's map is acne and not a shadow), and inked,
 * which is what makes a drift read as leaves rather than as a stain.
 *
 * It lies LEVEL at the height of the prop's own centre, so a region of it is
 * only honest on gentle ground — the generator sows it where the gradient is
 * under 0.05 and nowhere else — and a drift is 1.6 m across so the error at
 * its edge is about the chip's own thickness.
 */
export function buildLeafLitter(
  mats: CelMaterialFactory,
  rng: () => number,
): Part {
  const chip = (i: number): Part => {
    const m = new Part(
      `leaves${i}`,
      createBox({ width: 0.15 + rng() * 0.12, height: 0.025, depth: 0.12 + rng() * 0.1 }),
    );
    m.material = mats.get(FALLEN[Math.floor(rng() * FALLEN.length)]);
    m.rotation.y = rng() * Math.PI * 2;
    m.rotation.z = (rng() - 0.5) * 0.1;
    m.metadata = { noShadowCaster: true };
    return m;
  };
  const root = chip(0);
  root.position.y = 0.02;
  const n = 24 + Math.floor(rng() * 14);
  for (let i = 1; i < n; i++) {
    const m = chip(i);
    m.parent = root;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 0.8;
    m.position.set(Math.cos(a) * r, (rng() - 0.5) * 0.008, Math.sin(a) * r);
  }
  return root;
}

/**
 * A clump of bamboo: eight to eleven culms nine metres high, leaning out from
 * the clump a little, with the leaf carried in tufts over the top half — the
 * one cool green in a red valley, and the thing a hillside path is walked
 * between.
 *
 * NON-BLOCKING, the bramble's rule and for the fern's reason: a culm is ten
 * centimetres thick and a clump is mostly air at head height, so a box round
 * one would stop rounds through a metre of daylight. The tufts start at half
 * the height, far clear of the hit sphere.
 */
export function buildBamboo(
  mats: CelMaterialFactory,
  rng: () => number,
): Part {
  let root: Part | null = null;
  const culms = 8 + Math.floor(rng() * 4);
  for (let i = 0; i < culms; i++) {
    const h = 7.5 + rng() * 3;
    const a = rng() * Math.PI * 2;
    const r = i === 0 ? 0 : 0.2 + rng() * 0.7;
    const culm = new Part(
      `bamboo${i}`,
      createCylinder({ height: h, diameterTop: 0.07, diameterBottom: 0.12 + rng() * 0.05, tessellation: 5 }),
    );
    culm.material = mats.get(rng() < 0.3 ? BAMBOO_OLD : BAMBOO_CULM);
    const lean = 0.03 + r * 0.06;
    if (!root) {
      root = culm;
      culm.position.y = h / 2;
    } else {
      culm.parent = root;
      // Relative to the root culm's centre.
      culm.position.set(Math.cos(a) * r, h / 2 - root.position.y, Math.sin(a) * r);
    }
    culm.rotation.z = -Math.cos(a) * lean;
    culm.rotation.x = Math.sin(a) * lean;
    const tufts = 3;
    for (let k = 0; k < tufts; k++) {
      const tuft = new Part(
        `bamboo-leaf${i}-${k}`,
        createBox({ width: 1.5 + rng() * 0.6, height: 0.4, depth: 0.8 + rng() * 0.4 }),
      );
      tuft.parent = culm;
      const f = 0.55 + (k / tufts) * 0.42;
      tuft.position.set(0, h * f - h / 2, 0);
      tuft.rotation.y = rng() * Math.PI * 2;
      tuft.rotation.z = (rng() - 0.5) * 0.5;
      tuft.material = mats.getTranslucent(
        k === tufts - 1 ? BAMBOO_LEAF_LIT : BAMBOO_LEAF,
        CONFIG.graphics.translucency.canopy,
      );
      marksSway(tuft, "canopy");
    }
  }
  return root!;
}
