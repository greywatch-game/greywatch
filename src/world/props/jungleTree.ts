/**
 * props/jungleTree.ts — buildJungleTree, the jungle palm, and buildLianaVeil,
 * the curtain it hangs from its crown. Its fronds are laid by `./frond.ts`.
 * Part of the scatter set: follows the contract in `./index.ts`.
 */
import { floats, GeometryBuffer } from "../../geometry/buffer";
import { createCylinder } from "../../geometry/primitives";
import { CONFIG } from "../../config";
import type { CelMaterialFactory } from "../../shaders/CelShader";
import { Part } from "../parts";
import { mulberry32 } from "../rng";
import { frondBend, marksSway, rigPhase, swayRig } from "../sway";
import {
  type Flat,
  loft,
  newSheet,
  prism,
  type Ring,
  type Sheet,
  sheetData,
  type V3,
  leafLens,
  loftData,
  v3add,
  v3dist,
  v3lerp,
} from "./geometry";
import { rigVerts } from "./crown";
import { layFrond } from "./frond";
import { JUNGLE_BARK, VINE } from "./palette";

// The jungle palm's crown, and the veil hung from it: the same two values as
// the broadleaf's, pulled most of the way to OLIVE. A feather frond is read as
// forty leaflets each with a lit half and a shade half, and at the broadleaf's
// saturation those bands posterise into stripes of grass green; a sage crown
// is read by its value, which is what the reference draws it in
// (`reference-media/jungletrees.jpg`). No draw call: the crown is its own
// merge group already, being the only thing on the `frond` layer with the veil.
export const PALM_LEAF = "#36472c";
export const PALM_LEAF_LIT = "#5e7346";

/**
 * Where one liana strand takes hold, in the trunk's own frame relative to the
 * veil's collar: `a` around the axis, `r` out from it, `y` up or down from the
 * collar's centre. Built by `buildJungleTree` out of the frond ring it has just
 * made and consumed by `buildLianaVeil` — see both for why the tree is what
 * decides this.
 */
export interface LianaHang {
  a: number;
  r: number;
  y: number;
  /**
   * The frond's motion where the strand takes hold — `frondBend` of how far
   * along it, and its phase — so the strand rides the blade it hangs off
   * (`world/sway.ts`). 0 for a strand on the bole, which does not move.
   */
  bend: number;
  phase: number;
}

/**
 * `data` with one sway RIG (`swayRig`) written over its filler `uv` on every
 * vertex — for a part that rides one point of a rigged frond whole.
 */
function withRig(data: GeometryBuffer, rig: readonly [number, number]): GeometryBuffer {
  const n = (data.positions?.length ?? 0) / 3;
  const uvs = new Array<number>(n * 2);
  for (let i = 0; i < n; i++) {
    uvs[i * 2] = rig[0];
    uvs[i * 2 + 1] = rig[1];
  }
  data.uvs = floats(uvs);
  return data;
}

/**
 * The share of a frond's leaflets its middle and its far drawing are laid
 * with. The far one's are teeth (`toothedBlade`): laid as leaflets, so few are
 * loose lozenges hung in the air, and a frond far off is one unbroken shape
 * with a fringe.
 */
const COARSE_PINNAE = [0.7, 0.35] as const;

/** What `jungleCrown` lays, in the frame its `at` answers in. */
export interface JungleCrown {
  /** The knot every frond leaves from, which stands still. */
  boss: Part;
  /** The live fronds, RIGGED: each owes `marksSway(…, "frond")`. */
  lit: Sheet;
  shade: Sheet;
  /** The dead ones, in the bark's colour, which hang stiff. Often empty. */
  dry: Sheet;
  /** Where the older fronds run. */
  boughs: { a: number; pts: V3[]; phase: number }[];
}

/**
 * The jungle tree's CROWN: its head and its fronds, for the forest's own trees
 * and for the ones growing on a building (`kit/palmHead.ts`). `at` is the bole
 * at a height above the foot of a forest tree, whose head is at 9 to 10.2 m;
 * `own` is the tree's stream, `turn` turns the crown, and `lean` seeds the beats.
 */
export function jungleCrown(
  own: () => number,
  turn: number,
  lean: number,
  at: (h: number) => Ring,
  detail = 1,
  level = 0,
): JungleCrown {
  const coarse = level > 0;
  const far = level > 1;
  // The CROWN HEAD: the knot of frond bases the bole runs up into and every
  // frond leaves from. Unmarked, because it is what buries the fronds' roots
  // while they sway — `buildPalm`'s boss, for its reason. It starts inside the
  // bole, so it rises out of the trunk rather than sitting on it as a cap, and
  // its flutes are the old leaf bases standing proud.
  const HEAD: readonly Flat[] = [
    [9.0, 0.19],
    [9.4, 0.26],
    [9.7, 0.29],
    [9.95, 0.23],
    [10.1, 0.1],
    [10.16, 0.02],
  ];
  const boss = loft(
    "jungle-boss",
    HEAD.filter((_, i) => !far || i % 2 === 0).map(([h, r]) => ({ ...at(h), r })),
    far ? 5 : 7,
    Array.from({ length: 7 }, () => (own() - 0.5) * 0.24).slice(0, far ? 5 : 7),
  );

  // The FRONDS, and the whole of what this tree is drawn by now. It was a
  // crown of slabs — two tiers of lozenge plates under rings of two-segment
  // blades — and at every distance a player sees it from it read as green
  // boards stacked on a post: one value per slab, and a silhouette of a dozen
  // straight edges. A frond here is a feather: a bare stalk out of the head,
  // then a rachis carrying a LEAFLET per interval a side (`featherBlade`).
  //
  // **The leaflets are separate leaves, and that was measured against the
  // reference rather than argued.** Three cuts came before this one. Loose
  // triangles strung along a stalk came back as combs of spikes, thin and
  // hard. A broad blade cut at its edge into fourteen teeth a side fixed the
  // weight and read as a saw, the teeth too few and too big beside the
  // reference's forty-odd leaves. The same blade cut into twenty swept straps
  // read as paper bunting. What reads as the reference is a leaflet shaped
  // like a willow leaf — footed at a point on the rib, widest two fifths of
  // the way out and closing to a round end — at about forty-five degrees to
  // the rachis, twenty-six a side, each overlapping the next and lying OVER it
  // (`shingle`), so the frond is full where they overlap and fringed where
  // they part, and every leaflet carries its own lit half and shade half.
  //
  // Each frond leaves the crown head climbing, on a stalk that stands out of
  // it like the spokes of a vase, and arches over, the turn gathered toward
  // the tip (`curl`) so the far end hangs where a circular arc would only
  // dip; the OLDER it is the lower it leaves, the longer it is and the harder
  // it falls, so the young ones stand up out of the middle and the old ones
  // spread round them and hang. Turned by the golden angle, so no two
  // neighbours lie over each other. The blade also TWISTS onto its side toward
  // the tip, as a king palm's does, so a frond seen from the side is a whole
  // feather rather than a fringe seen edge-on.
  //
  // **The lowest leaf hangs at ~6.5 m on a scale-1 tree** (5.6 at the
  // region's 0.85), measured over two hundred seeds — an old frond's tip and
  // the leaflets hanging off it. Three times the hit sphere's 1.7 m, so
  // nothing a round can find is up here. Hang the old fronds harder and that
  // is the number that moves.
  //
  // **The top is ~11.35 m**, the youngest frond's arch, under the frozen
  // `PROP_BODIES.jungleTree.visualTop` of 11.6. The collider still runs to
  // 11.2, a metre over the head now; up there it is inside the knot of stalks.
  //
  // Budget: some fourteen hundred of these stand on Greyfen, so a leaflet is
  // fourteen hundred in the scene and they are counted — four vertices a
  // leaflet, which its top and its underside share, and three at each rib
  // station for both halves; twenty-six a side on twelve to fourteen fronds,
  // ~4,300 vertices a tree. Measured against the blade crown it replaced, at
  // four vantages in the southern forest, the frame rate is inside the
  // run-to-run spread; what it costs is ~1.5 M scene vertices and ~3 s of
  // round install, and leaflets a side are the lever for both.
  //
  // **That lever is the foliage setting's** (`detail`, `CONFIG.graphics.
  // foliage`): a lower rung lays fewer leaflets a side on a rachis cut into
  // as many intervals, so the rib's stations go with them — a leaflet and its
  // share of the rib are ~10 vertices a frond. Each leaflet is footed across
  // its own interval, so a longer interval is a WIDER leaflet and the blade
  // stays as full as it was without anybody growing it. That is deliberately
  // NOT capped as the broadleaf's `maxGrow` caps a cluster: a frond held to
  // its full-detail leaflet width is a comb with sky between the teeth, and
  // fewer, broader leaflets read as the same full feather from anywhere past
  // a few metres. Nothing about where a frond goes moves: the rachis is the
  // same curve sampled more coarsely, and every frond draws the full count of
  // `ragged` whatever it lays, so every draw after it in `own` is the one it
  // always was. High is the tree it was, vertex for vertex.
  const pinnaeAt = (full: number): number =>
    coarse ? Math.max(4, Math.round(full * Math.min(detail, COARSE_PINNAE[level - 1]))) : Math.max(6, Math.round(full * detail));
  const lit = newSheet();
  const shade = newSheet();
  const dry = newSheet();
  // One frond (`layFrond`) of `full` leaflets a side at full detail and
  // `pinnaeAt(full)` on this rung, out along `a` from `from`, into `sheet`.
  const frond = (
    a: number,
    from: V3,
    stalk: number,
    len: number,
    e0: number,
    e1: number,
    curl: number,
    full: number,
    W: number,
    fold: number,
    roll: number,
    twist: number,
    sheet: Sheet,
    phase?: number,
    limp = false,
  ): V3[] =>
    layFrond(
      {
        a,
        from,
        stalk,
        len,
        e0,
        e1,
        curl,
        W,
        fold,
        roll,
        twist,
        phase,
        pinnae: pinnaeAt(full),
        // Drawn at the full count and laid at this rung's — see `pinnaeAt`.
        ragged: [0, 1].map(() => Array.from({ length: full }, () => (own() - 0.5) * 0.3)),
        stalkR: [0.1, 0.055],
        // A dead frond's leaflets have shrivelled and fallen in along it.
        sweep: limp ? 2.2 : 1.05,
        girth: limp ? 0.7 : 1.3,
        shingle: 0.45,
        level,
      },
      sheet,
    );

  // Where the older fronds ended up, for the veil's hang points below: a
  // liana hangs from foliage that EXISTS rather than from a radius that hopes
  // to be under some.
  const boughs: { a: number; pts: V3[]; phase: number }[] = [];
  const fronds = 12 + Math.floor(own() * 3);
  for (let k = 0; k < fronds; k++) {
    // 0 the youngest, upright in the middle; 1 the oldest, low and drooping.
    const age = k / (fronds - 1);
    const a = turn + k * 2.39996 + (own() - 0.5) * 0.3;
    const len = 4.0 + age * 1.4 + own() * 0.6;
    const e0 = 0.8 - age * 0.45 + (own() - 0.5) * 0.12;
    const e1 = -1.0 - age * 0.5 - own() * 0.15;
    const root = at(9.8 - age * 0.35);
    const from: V3 = [root.x - Math.sin(a) * 0.08, root.y, root.z - Math.cos(a) * 0.08];
    // Young fronds are the fresh green, old ones the dark.
    const sheet = own() < 0.95 - age * 0.75 ? lit : shade;
    const W = len * (0.13 + own() * 0.03);
    const roll = (own() - 0.5) * 0.4;
    const twist = (own() < 0.5 ? -1 : 1) * (0.35 + age * 0.35 + own() * 0.25);
    // The phase this frond moves on, from numbers already drawn — a draw from
    // `own` here would re-cut every leaflet after it.
    const phase = rigPhase(a, k + lean);
    const stalk = 0.9 + own() * 0.4;
    const pts = frond(a, from, stalk, len, e0, e1, 1.4, 26, W, 0.3 + age * 0.3, roll, twist, sheet, phase);
    if (age >= 0.5) boughs.push({ a, pts, phase });
  }

  // DEAD FRONDS on some, hanging down the bole under the crown in the bark's
  // colour — the skirt of old leaf a palm carries until it falls. Limp and
  // narrow, and turned over (`roll` of a half turn) so its leaflets fall AWAY
  // from the bole it hangs down rather than into it. Not marked — a dead
  // frond hangs stiff while the crown above it moves, and its root is inside
  // the head, which does not move either.
  const dead = own() < 0.45 ? 0 : own() < 0.6 ? 1 : 2;
  for (let k = 0; k < dead; k++) {
    const a = own() * Math.PI * 2;
    const root = at(9.5 - own() * 0.3);
    const e0 = -0.85 - own() * 0.2;
    frond(a, [root.x, root.y, root.z], 0.5, 2.6 + own() * 0.8, e0, e0 - 0.4, 1, 14, 0.3, 1.6, Math.PI, 0, dry, undefined, true);
  }
  return { boss, lit, shade, dry, boughs };
}

/**
 * Jungle palm: a buttressed, fluted bole running bare for two storeys into a
 * crown head, and a fountain of FEATHER FRONDS out of it on bare stalks — the
 * young ones standing up out of the middle and arching over, the old ones
 * spread round them and hanging, each a rachis carrying twenty-six leaflets a
 * side and twisting onto its edge toward the tip. The tall counterpart to
 * the pine — where a pine is a cone you see the whole of, this is a column
 * with the foliage held above the fight, so a stand of them roofs the sky
 * without closing the sight lines under it.
 *
 * **It was a hardwood crowned with slabs** — two tiers of lozenge plates under
 * rings of two-segment blades, carried on limbs — and from every distance a
 * player sees it from it read as green boards stacked on a post. The look this
 * game is drawn in finds an edge where depth steps or bends and gives a face
 * one value per band, so a slab is one shape and one tone however big it is.
 * A frond is the opposite: a feather of separate LEAFLETS (`featherBlade`),
 * each footed at a point on the rib, overlapping the next like a shingle and
 * creased down its midrib into a lit half and a shade half — fifty strokes a
 * frond the ink and the bands can find, made of geometry, which is the only
 * way this look can have them (`reference-media/jungletrees.jpg` is the
 * target). It was first a broad blade cut at its edge into a fringe of
 * fourteen pinnae a side, and beside the reference that read as a saw: the
 * reference's frond is read leaflet by leaflet. The crown lets the sky
 * through between the leaflets, so the forest floor is dappled rather than
 * shut.
 *
 * Four things about the shape are load-bearing rather than decorative:
 *
 * - **The lowest leaf hangs at ~6.5 m** on a scale-1 tree (5.6 m at the
 *   region's 0.85), three times clear of the 1.7 m hit sphere — the oldest
 *   frond's tip and the leaflets hanging off it. The collider is the trunk and
 *   its buttress core only (see `PROP_BODIES`), so anything at chest height
 *   would be foliage rounds pass straight through — the pine's rule. The
 *   climber below is the one leaf under the crown, and it is pressed flat on
 *   the bark.
 * - **The bole stays inside the collider's 0.5 m half-width up to the crown**
 *   — flare, flutes and bend together — so the column a round stops on is the
 *   column you see. The BUTTRESSES do not, and are shaped so that what is
 *   outside is low: steep against the bole and falling away, under a metre
 *   high at the box's corner and a surface root under 0.3 m past it. They are
 *   what makes the trunk read as tropical at all; a bare cylinder of this
 *   height is a telegraph pole.
 * - **The fronds sway and the crown head does not**, and every frond's root is
 *   inside it: `buildPalm`'s rule, for `world/sway.ts`'s reason. The stalk is
 *   part of the frond and rigged with it, its bend 0 at the root.
 * - **The crown stays under 11.6 m**, the frozen
 *   `PROP_BODIES.jungleTree.visualTop` — the youngest frond's arch reaches
 *   ~11.35, which is why the head sits LOW (9.0 to 10.2 m) and the fronds
 *   leave it climbing: the vertical room is the root to that ceiling.
 *
 * **Its detail comes from a stream of its OWN, and neither of the two it is
 * handed.** `rng` is the map's shared scatter stream and every draw from it
 * moves every tree, fern and flag walk after this one, so this takes exactly
 * the forty-eight draws it always took, in the same order; `sub` is the veil's
 * (below), and a draw taken from it would re-hang every curtain on the map.
 * So the flutes, the bend, the extra buttresses, the fronds, every leaflet and
 * the climber are drawn from `own`, a generator keyed off this tree's first
 * shared draw — distinct per tree, fixed per layout, and invisible to both of
 * the others. Most of the forty-eight are taken and thrown away now (see the
 * crown).
 *
 * **Some of them carry the belt's mid-story, and it is a CHILD of the trunk
 * rather than a prop placed near one.** `buildLianaVeil` is the curtain and
 * carries the argument for why the layer exists at all; what belongs here is
 * why it is built from inside a tree. A veil has to hang from a crown, and a
 * scattered prop cannot find one — `findSpot`'s burial test pushes anything
 * non-blocking out of a `blocking` tree's box, so a mid-story sampled as its
 * own region lands in the GAPS between the trunks, and neither the anchor's
 * height nor the tree's scale is known to the other. Hung here, all three
 * answer themselves: the veil is parented to the trunk, rides its scale, and
 * hangs at a fixed point on it.
 *
 * **`sub` is why that costs the map nothing, and it is load-bearing.** Every
 * draw the veil makes comes from a stream of its own, so the shared scatter
 * stream sees exactly the draws it saw before this existed and not one more —
 * which is what leaves all 354 trees, all 149 fern clumps and all five flag
 * walks on Greyfen where they already were. Drawing the veil from `rng` would
 * reroll the entire dressing field of any map with a jungle belt on it. It
 * defaults to `rng` so a caller with one stream stays a three-argument call;
 * `MapBuilder.scatterRegion` is what mints the real one.
 *
 * **It is the most-placed model on its map by a wide margin** — some fourteen
 * hundred on Greyfen — so it is budgeted as dressing, a vertex here being
 * fourteen hundred in the scene. That is what the shapes below are chosen
 * against: an outline where a box read as a board, a loft where a cylinder
 * read as a pole, a leaflet at four vertices that its top and its underside
 * SHARE, and nothing that only the far side of a leaf could see — about 4,300
 * vertices a tree on average, most of them fronds, at the Trees setting's
 * `high`; `low` lays fewer leaflets a side for ~2,700 (see the fronds). Built from parts
 * (`world/parts.ts`), like the maple, so none of it is uploaded to the device
 * on its way to the merge, and the whole crown is three of them (`Sheet`):
 * the lit sage, the shade sage and the dead fronds.
 *
 * `level` is how far off this drawing is for (`CONFIG.graphics.culling.levels`):
 * 0 the tree above, 1 the middle one and 2 the far. A coarser one takes the
 * same draws, so every frond leaves the same head on the same curve, and its
 * leaflets are fewer and plainer, and the far one's fronds are each a single
 * toothed blade (`toothedBlade`); the far one has no climber, and its roots and its vines are cut plainer. `detail`
 * reaches it only as a ceiling: never more leaflets than the near one has.
 *
 * Nothing here is scaled non-uniformly — `renderOutline` extrudes along vertex
 * normals and `GeometryBuffer.transform` does not re-normalise them, so a squashed
 * part grows a lopsided ink shell.
 */
export function buildJungleTree(
  mats: CelMaterialFactory,
  rng: () => number,
  sub: () => number = rng,
  detail = 1,
  level = 0,
): Part {
  const coarse = level > 0;
  const far = level > 1;
  const bark = mats.get(JUNGLE_BARK);
  const vine = mats.get(VINE);
  const leaf = mats.getTranslucent(PALM_LEAF, CONFIG.graphics.translucency.canopy);
  const leafLit = mats.getTranslucent(PALM_LEAF_LIT, CONFIG.graphics.translucency.canopy);
  // A hardwood carries its own weight — a fifth of the pine's already-slight
  // lean, and only enough that a stand of them is not a row of posts. The
  // first shared draw, and the seed of this tree's own stream (see the
  // header): `mulberry32` hands out whole multiples of 2^-32, so the product
  // is an exact integer and no two trees on a map share it.
  const lean = rng();
  const own = mulberry32(Math.floor(lean * 4294967296) ^ 0x2c1b3c6d);

  // Everything below is in the trunk's own frame, whose origin is 5.6 m up
  // (MapBuilder scales that and stands it on the ground), so a height above
  // the FOOT is `h + FOOT`.
  const FOOT = -5.6;
  // The bole's girth, as [height above the foot, radius]: a flare into the
  // roots, a quick narrowing to the column, and a slow taper to the crown. The
  // whole of it is inside the collider's 0.5 m half-width from 0.4 m up, with
  // the flutes and the bend below included — 0.47 at chest height, and 5% of
  // flute puts that at 0.49.
  const GIRTH: readonly Flat[] = [
    [-0.6, 0.62],
    [0, 0.6],
    [0.4, 0.52],
    [1.1, 0.47],
    [2.6, 0.43],
    [5.4, 0.36],
    [7.8, 0.285],
    [9.9, 0.2],
  ];
  // It wanders, a few centimetres either way, and only above head height:
  // a straight bole of this height is the other half of the telegraph pole.
  const bendAmp = 0.05 + own() * 0.05;
  const bendRate = 0.35 + own() * 0.25;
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
    const w = bendAmp * Math.sin(h * bendRate + bendPhase) * Math.min(1, Math.max(0, h - 1.5) / 4);
    return { x: Math.cos(bendDir) * w, y: h + FOOT, z: Math.sin(bendDir) * w, r };
  };
  const SIDES = far ? 5 : 8;
  const flute = Array.from({ length: 8 }, () => (own() - 0.5) * 0.1).slice(0, SIDES);
  // The middle one keeps the near bole and roots whole: their triangles are
  // big enough that a different one coming in through them is seen. The far
  // one's, on fewer sides, is cut inside the near one, which casts for it: so
  // it is as much wider, and not in its own shade.
  const stout = far ? 1.2 : 1;
  const rings = far ? GIRTH.filter((_, i) => i !== 0 && i !== 2 && i !== 4 && i !== 6) : GIRTH;
  // It stops at 9.9 m, inside the crown head, where it once ran on to 11.2 and
  // stood through the top of its own crown: from above, a forest of green
  // plates each with a stump in the middle. The collider still runs to 11.2 —
  // in among the fronds' stalks, where nothing can tell.
  const trunk = loft(
    "jungle-trunk",
    rings.map(([h]) => {
      const b = bole(h);
      return { ...b, r: b.r * stout };
    }),
    SIDES,
    flute,
  );
  trunk.position.y = -FOOT;
  trunk.material = bark;
  trunk.rotation.z = (lean - 0.5) * 0.05;

  // Buttress roots: plank fins standing out of the bole, steep against it and
  // falling away in a curve to a root that runs on along the ground. The
  // profile is concave on purpose — a fin cut as a triangle or a box reads as
  // cardboard propped against a post, and the curve is what reads as wood
  // that grew there. Thick at the bole and thinning to the tail.
  //
  // Four or five of them. The first three take their heights from the shared
  // stream, as the three boxes they replace did; the rest are the tree's own,
  // and lower.
  const finTurn = rng() * Math.PI * 2;
  const finRise = [rng(), rng(), rng()];
  const fins = own() < 0.5 ? 4 : 5;
  for (let i = 0; i < fins; i++) {
    const a = (i / fins) * Math.PI * 2 + finTurn + (own() - 0.5) * 0.5;
    const h = i < 3 ? 2.3 + finRise[i] * 0.5 : 1.5 + own() * 0.9;
    // Where it meets the ground, and where the root running on from it sinks.
    const foot = 0.75 + h * 0.12 + own() * 0.2;
    const end = foot + 0.3 + own() * 0.35;
    const outline: Flat[] = [
      // Inside the bole, from under the ground to above where it leaves.
      [0.1, -0.6],
      [0.1, h + 0.15],
      // Where it leaves the bole, and down the curve.
      [0.4, h],
      [0.55, h * 0.5],
      [0.8, h * 0.2 + 0.06],
      [foot, 0.22],
      // The root's tail, and down into the ground under it — deep enough to
      // stay buried on a slope the tree does not know it stands on.
      [end, 0.05],
      [end - 0.08, -0.6],
    ];
    const thick = [0.26, 0.26, 0.24, 0.2, 0.16, 0.12, 0.07, 0.08];
    // Inside the bole, inside the bole, and under the ground. The far one's
    // curve is two straights.
    const kept = (_: unknown, p: number): boolean => !far || p === 0 || p === 1 || p === 3 || p === 6 || p === 7;
    const fin = prism(`jungle-buttress${i}`, outline.filter(kept), thick.filter(kept), { skip: far ? [0, 4] : [0, 1, 7] });
    fin.parent = trunk;
    fin.position.y = FOOT;
    fin.rotation.y = a;
    fin.material = bark;
  }

  // The rest of the shared stream's forty-eight. The crown they used to place
  // — two tiers of plates and two rings of blades — is gone, and these are
  // taken and not spent (bar the first, which turns the crown) so every tree,
  // fern and flag walk sown after this one stays where it was.
  const crownTurn = rng() * Math.PI * 2;
  for (let i = 0; i < 42; i++) rng();

  const { boss, lit, shade, dry, boughs } = jungleCrown(own, crownTurn, lean, bole, detail, level);
  boss.parent = trunk;
  boss.material = vine;

  const crown = (name: string, s: Sheet, material: typeof leaf, sways: boolean): void => {
    if (!s.indices.length) return;
    const mesh = new Part(name, sheetData(s));
    mesh.parent = trunk;
    mesh.material = material;
    // The live crown is RIGGED rather than ramped: each frond bends from its
    // own root in the head, which does not move, so nothing slides over it.
    // It used to be on the canopy ramp and travelled as one piece — every
    // frond is nine to eleven metres up, so every frond got the same travel.
    if (sways) marksSway(mesh, "frond");
  };
  crown("jungle-fronds-lit", lit, leafLit, true);
  crown("jungle-fronds", shade, leaf, true);
  crown("jungle-fronds-dead", dry, bark, false);

  // A CLIMBER on some of them — a vine winding up the bole with broad leaves
  // pressed flat to the bark, the aroid every rainforest trunk carries. It is
  // the one leaf under the canopy, and it may be because it is ON the trunk:
  // flat on a face and never more than a hand's breadth off the bark, so it
  // changes nothing a round or a body meets. It is also the only detail on
  // this tree at the height a player actually looks, which is what it is for.
  // Not every tree, for the veil's reason — a climber on every trunk is a
  // plantation's stakes.
  if (!far && own() < 0.3) {
    const from = 0.25;
    const to = 5.5 + own() * 2.5;
    const turns = (1.1 + own() * 0.8) * (own() < 0.5 ? 1 : -1);
    const phase = own() * Math.PI * 2;
    // Round the bole a clear hand off the widest flute, at `t` of the way up.
    const wind = (t: number, off: number): Ring & { th: number } => {
      const b = bole(from + (to - from) * t);
      const th = phase + turns * Math.PI * 2 * t;
      const r = b.r * 1.05 + off;
      return { x: b.x + Math.sin(th) * r, y: b.y, z: b.z + Math.cos(th) * r, r: 0, th };
    };
    const steps = 22;
    const stem = loft(
      "jungle-climber",
      Array.from({ length: steps }, (_, i) => ({
        ...wind(i / (steps - 1), 0.025),
        r: 0.026 - (0.012 * i) / (steps - 1),
      })),
      4,
    );
    stem.parent = trunk;
    stem.material = vine;
    // Its leaves, in two greens: `leafLens`, hanging face out off the stem and
    // crowded along it, the aroid's broad blade. The canopy's greens but NOT its
    // material: a leaf flat on bark has no sky behind it to glow against, and it
    // may not drift off the trunk it grips, and a translucent part that
    // disagrees with its fellows about the sway mark is a merge group of its
    // own. Plain matte, it goes into the palette with the bark.
    const dark = newSheet();
    const fresh = newSheet();
    const count = 30 + Math.floor(own() * 12);
    for (let k = 0; k < count; k++) {
      const at = wind((k + 0.5 + (own() - 0.5) * 0.8) / count, 0.05);
      const th = at.th + (own() - 0.5) * 0.5;
      const out: V3 = [Math.sin(th), 0, Math.cos(th)];
      // Off to either side of the stem in turn, and its tip a little off the bark.
      const lean = (k % 2 ? 1 : -1) * (0.35 + own() * 0.7);
      const d: V3 = [out[0] * 0.3 + out[2] * lean, -1, out[2] * 0.3 - out[0] * lean];
      const L = 0.2 + own() * 0.13;
      leafLens(own() < 0.3 ? fresh : dark, [at.x, at.y, at.z], d, out, L, L * 0.36);
    }
    for (const [name, sheet, hex] of [
      ["jungle-climber-leaf", dark, PALM_LEAF],
      ["jungle-climber-leaf-lit", fresh, PALM_LEAF_LIT],
    ] as const) {
      if (!sheet.indices.length) continue;
      const leaves = new Part(name, sheetData(sheet));
      leaves.parent = trunk;
      leaves.material = mats.get(hex);
    }
  }

  // The mid-story. Not every tree: a belt where every trunk wore the same
  // curtain would read as a manufactured screen, and the gaps are what let the
  // layer scatter through the stand rather than ring each trunk in it.
  //
  // **The share is stated per TREE and tuned against the STAND**, which is why
  // it fell from 0.45 to 0.16 when Greyfen's forest thickened. The veil was
  // added to fill eight metres of empty air between a fern and the lowest
  // frond, and at a trunk every ten metres it took nearly half of them to do
  // it. At a trunk every four that air is full of trunks, and the same share
  // would hang three times the curtain in the same volume — a screen, which is
  // the thing this fraction exists to avoid. Sixteen per cent of the denser
  // valley is about a hundred and sixty veils, which is what the sparse one
  // had: the layer keeps its absolute weight while the forest around it
  // triples. It is also the most expensive thing this builder can draw (a veil
  // is about as many triangles as the tree it hangs on), so the number is
  // worth getting right twice over.
  if (sub() < 0.16) {
    // The collar hangs at 4.05 above the trunk's own centre — 9.65 m up a
    // scale-1 tree, half sunk in the crown head (9.0 to 10.2 in the same
    // frame's heights above the foot), so it is gathered where the fronds
    // leave the bole rather than floating under them. Every hang below is
    // stated relative to that line.
    const hangs: LianaHang[] = [];
    // One on the bole, so the collar is visibly holding something. Everything
    // else is out under a frond.
    hangs.push({ a: sub() * Math.PI * 2, r: 0.55, y: 0.02, bend: 0, phase: 0 });
    // The rest, each under one of the older fronds, taken in turn from a
    // random start so no two trees drape the same way. `r` is where along the
    // frond the vine took hold and `y` is the rachis's own height there, which
    // is what puts the strand's top in the fringe instead of beside it.
    const first = Math.floor(sub() * boughs.length);
    for (let i = 0; i < 4; i++) {
      const b = boughs[(first + i) % boughs.length];
      // Out under the frond and BOUNDED there rather than run to its tip,
      // which falls further than `buildLianaVeil`'s hem may start.
      const r = 1.5 + sub() * 1.6;
      const at = b.pts.findIndex((p) => Math.hypot(p[0], p[2]) >= r);
      const p0 = b.pts[Math.max(0, at - 1)];
      const p1 = b.pts[at < 0 ? b.pts.length - 1 : at];
      const r0 = Math.hypot(p0[0], p0[2]);
      const r1 = Math.hypot(p1[0], p1[2]);
      const u = Math.min(1, Math.max(0, (r - r0) / (r1 - r0 || 1)));
      const under = p0[1] + (p1[1] - p0[1]) * u - 0.06;
      // Where along the frond it took hold, which is how much of the frond's
      // motion the strand rides: it hangs off the blade, so it moves with it.
      const along = at < 0 ? 1 : (Math.max(0, at - 1) + u) / (b.pts.length - 1);
      hangs.push({
        bend: frondBend(along),
        phase: b.phase,
        a: b.a + (sub() - 0.5) * 0.3,
        r,
        // FLOORED at -0.4 — 9.25 m up a scale-1 tree, the lowest a hang may
        // start and the number the veil's hem is derived against (see
        // `buildLianaVeil`). Where an old frond has already fallen below
        // that by `r`, the strand starts inside its fringe instead.
        y: Math.max(-0.4, under - 4.05),
      });
    }
    const veil = buildLianaVeil(mats, sub, hangs, coarse);
    veil.parent = trunk;
    veil.position.y = 4.05;
  }
  return trunk;
}

/**
 * Liana veil: a curtain of vines hung from a canopy tree's own crown, leafed
 * along its length and ragged along its hem.
 *
 * **This exists to fill a band, and the band is the argument for it.** A fern
 * tops out at 1.2 m and a canopy tree's lowest frond hangs at 9, so a jungle
 * belt is a floor, eight metres of clear air, and a ceiling. That gap is what
 * makes a stand of trunks read as columns in a park rather than as jungle: the
 * eye gets no layer between its feet and the roof, so there is nothing for
 * distance to stack. Every other fix for it fights the belt's own promise —
 * more trunks is a thicker plantation, and foliage brought DOWN to chest height
 * is the thing `buildFernClump` explains at length must never exist. Hanging
 * the layer from ABOVE is the one direction that is free.
 *
 * **It is part of the TREE and not a prop of its own, and that is the whole of
 * why it hangs off anything.** It shipped as a `lianaVeil` scatter region
 * mirroring each tree region's footprint, on the reasoning that a region over a
 * belt puts a veil under a canopy. It does not, and the mechanism is the
 * opposite of incidental: `findSpot` rejects a spot buried in an existing
 * collider, a jungle tree is `blocking` with an 11.2 m box, and every tree
 * region builds before the veils — so the burial test pushed the mid-story into
 * the GAPS between the trunks by construction. Measured over the shipped
 * Greyfen: 179 veils, nearest trunk a median 4.62 m away against a canopy that
 * reaches 4.4 m, a hundred of them outside any canopy at all and thirty-nine
 * past six metres, hanging in open sky. No number could have fixed it, because
 * the anchor's height and the tree's scale were drawn independently and neither
 * knew the other. Hung from the crown there is nothing to keep in step: the
 * veil is a child of the trunk, rides its scale, and cannot be anywhere a tree
 * is not. See `buildJungleTree`, which is the only caller.
 *
 * **Nothing it draws is below 2.4 m, and that number is the whole safety
 * argument.** It clears the 1.7 m hit sphere by 0.7 m, so at any range worth
 * shooting across, a level sightline from a 1.55 m eye passes UNDER the hem —
 * the veil frames the shot instead of standing in it. That is what lets this be
 * non-blocking without repeating the fern's mistake: the fern rule is that
 * anything soft AT CHEST HEIGHT must be genuinely solid or genuinely absent,
 * and the way to obey it is to not be at chest height. So this carries no
 * collider, no `WorldBox` and nothing any ray in the game can find, which is
 * also why it can be hung at a density cover never could.
 *
 * The hem is DERIVED from that floor and the derivation now runs through the
 * TREE's scale rather than a scatter region's — see `drop` below. The tree is
 * the looser of the two (0.85 against the veil region's old 0.9) and the anchor
 * is a metre higher, which nets out as more rope: 6.4 m of fall against 5.6,
 * over a band that starts higher.
 *
 * **Where each strand starts is the CALLER's to say, and that is what makes the
 * layer worth having.** The obvious anchor is the bole, so anything within a
 * metre or so of the axis is under leaf from every angle. Built that way it is
 * genuinely attached and nearly useless: five strands inside a 2 m circle sit
 * within the trunk's own silhouette, so at the twenty metres a belt is read
 * across they thicken the column instead of filling the gap between columns,
 * and the eight metres of clear air the veil exists to close is still clear.
 * The older fronds reach four metres and more and are already built, so
 * `buildJungleTree` hands over the fronds it actually made and a strand hangs
 * from one — out where the curtain is between the trunks rather than on them,
 * and in leaf rather than beside it. That is the whole reason
 * this takes `hangs` instead of picking a radius.
 *
 * The collar is the one part meant to be seen at the top — the woody mass a
 * liana gathers where it meets the bole, sitting half inside the crown so it
 * emerges from the foliage, with one strand of its own so it is visibly
 * holding something.
 *
 * The hem is deliberately uneven. Strands cut to one length read as a curtain
 * rail; the whole silhouette is in the raggedness, which is the same lesson
 * `buildJungleTree` states about its fronds needing two segments.
 */
function buildLianaVeil(
  mats: CelMaterialFactory,
  rng: () => number,
  hangs: readonly LianaHang[],
  /** Cut for further off: half the leaves, each larger, and no second vine round a strand. */
  coarse = false,
): Part {
  const bark = mats.get(JUNGLE_BARK);
  const vineMat = mats.get(VINE);
  // What hangs in the canopy's own light gets the canopy's own translucency, so
  // a veil between you and the sky glows the way the fronds above it do.
  const leafMat = mats.getTranslucent(
    PALM_LEAF,
    CONFIG.graphics.translucency.canopy,
  );
  const leafLitMat = mats.getTranslucent(
    PALM_LEAF_LIT,
    CONFIG.graphics.translucency.canopy,
  );

  // The collar, and the root of the hierarchy. Assembled at the ORIGIN like
  // every builder in this set, so its centre is the hang line and every Y
  // below is relative to that; `buildJungleTree` is what lifts it to the
  // crown, and it writes this mesh's own `position`.
  //
  // Proud of the bole by ~8 cm at the height it is hung (the trunk tapers to
  // 0.52 there), which is what makes it a thickening on the trunk rather than
  // a band painted round it. Half of it is inside the crown and half below,
  // so it emerges from the foliage instead of sitting under it.
  const collar = new Part(
    "liana-collar",
    createCylinder({ height: 0.55, diameterTop: 0.58, diameterBottom: 0.7, tessellation: 6 }),
  );
  // **Deliberately unrotated.** A hexagon's facet alignment is invisible at
  // this size, and turning the root would turn every strand with it — off the
  // blade whose azimuth the caller computed it against, which is the one thing
  // this whole arrangement exists to get right. The tree carries a yaw of its
  // own from `scatterRegion`, and the collar rides that.
  collar.material = bark;

  const ropes: GeometryBuffer[] = [];
  const lit = newSheet();
  const shade = newSheet();
  // A leaf off a vine at `p`, out on bearing `turn` and down by `fall` radians.
  const hangLeaf = (p: V3, turn: number, fall: number, L: number, rig: readonly [number, number], fresh: boolean): void => {
    const s = Math.sin(fall);
    const k = Math.cos(fall);
    leafLens(fresh ? lit : shade, p, [Math.cos(turn) * k, -s, Math.sin(turn) * k], [Math.cos(turn) * s, k, Math.sin(turn) * s], L, L * 0.34, rig);
  };

  for (const hang of hangs) {
    // Where the strand takes hold: `a` around the trunk, `r0` out from it, and
    // `top` up or down from the collar — the underside of the blade the caller
    // picked, in the collar's own frame.
    const { a, r: r0, y: top } = hang;
    // The frond's motion at the hang, on every vertex of the strand: it rides
    // the blade it hangs off and has no motion of its own to disagree with it.
    const rig = swayRig(hang.bend, hang.phase, 0);
    // The hem, and the one number in here that is DERIVED rather than picked.
    // The floor is 2.4 m and the collar stands 9.65 m up the trunk, so a hang
    // is at `9.65 + top` — and the lowest a drooping blade offers is 9.25. The
    // veil rides the TREE's scale, so the hem lands at
    // `(9.65 + top - drop) * scale` and `jungleTree`'s minimum of 0.85 caps
    // the drop at 6.40. Anything here over that, or a `jungleTree` region
    // scattered below 0.85, and the veil's whole safety argument is gone with
    // no error to say so. Measured over 400 seeds at that worst case the
    // lowest thing any veil draws sits at 2.90 m.
    const drop = 3.6 + rng() * 2.3;
    const hem = top - drop;
    // How far the curtain swings out as it falls. A vine hangs plumb only if
    // nothing grew it outward, and a plumb one reads as a wire dropped down
    // the trunk. Modest, because `r0` is already out under a blade — the width
    // here is the ring's, not the swing's.
    const flare = 0.1 + rng() * 0.45;
    const sway = (rng() - 0.5) * 0.5;

    // The strand's line: outward by `flare` as it falls, and never straight,
    // because a straight one reads as a pole hung in the tree.
    const wave = rng() * Math.PI * 2;
    const amp = 0.06 + rng() * 0.08;
    const line = (t: number, turn = 0, off = 0): V3 => {
      const w = Math.sin(wave + t * 5.5) * amp * Math.min(1, t * 4);
      return [
        Math.sin(a) * (r0 + flare * t) + Math.cos(a) * (sway * t + w) + Math.cos(turn) * off,
        top - drop * t,
        Math.cos(a) * (r0 + flare * t) - Math.sin(a) * (sway * t + w) + Math.sin(turn) * off,
      ];
    };
    const rope = (steps: number, sides: number, r: number, to: number, turns: number, off: number): void => {
      const rings = Array.from({ length: steps + 1 }, (_, i): Ring => {
        const t = (i / steps) * to;
        const [x, y, z] = line(t, wave + t * turns, off);
        return { x, y, z, r: r * (1 - 0.6 * (i / steps)) };
      });
      // On the FROND layer, with the frond's own rig at the hang: the crown it
      // hangs from is rigged, and a strand on the canopy ramp would travel a
      // third of a metre under a blade that moves a few centimetres there. The
      // COLLAR is left out: it is a thickening on the bole, which does not move.
      ropes.push(withRig(loftData(rings, sides), rig));
    };
    rope(coarse ? 4 : 8, coarse ? 3 : 4, 0.045, 1, 0, 0);
    // A thinner one climbing round it, which stops short of its end.
    const wound = 0.5 + rng() * 0.4;
    if (!coarse) rope(13, 3, 0.022, wound, 17, 0.06);

    // Leaves down the strand, and they are what the layer is actually SEEN by:
    // the vine itself is under a pixel at the range a belt is read across. Many
    // and small, every way round it, thickest in its upper half. None passes
    // the hem, which is the one edge that must not creep downward.
    const leaves = 22;
    for (let j = 0; j < leaves; j++) {
      const t = 0.03 + 0.93 * Math.pow((j + rng()) / leaves, 1.25);
      const L = (0.24 + rng() * 0.16) * (1 - 0.3 * t) * (coarse ? 1.5 : 1);
      const turn = j * 2.39996 + wave + (rng() - 0.5) * 0.8;
      const fall = 0.55 + rng() * 0.6;
      const fresh = rng() < 0.45 - t * 0.35;
      if (coarse && j % 2 === 1) continue;
      const p = line(t);
      hangLeaf([p[0], Math.max(p[1], hem + L), p[2]], turn, fall, L, rig, fresh);
    }
  }

  // SWAGS: a vine slung from the bole to where a strand takes hold, hanging in a
  // curve between them. Its bend runs from nothing at the bole to the frond's at
  // the far end, on the one phase, so neither end parts from what holds it.
  const from = hangs[0];
  for (const to of hangs.slice(1, 3)) {
    const sag = 1.1 + rng() * 1.1;
    const p0: V3 = [Math.sin(from.a) * 0.25, from.y, Math.cos(from.a) * 0.25];
    const p1: V3 = [Math.sin(to.a) * to.r, to.y, Math.cos(to.a) * to.r];
    const slung = (u: number): V3 => v3add(v3lerp(p0, p1, u), [0, -4 * sag * u * (1 - u), 0]);
    const ride = (u: number): [number, number] => swayRig(to.bend * u, to.phase, 0);
    const steps = coarse ? 5 : 9;
    const sides = coarse ? 3 : 4;
    const swag = loftData(
      Array.from({ length: steps + 1 }, (_, i): Ring => {
        const [x, y, z] = slung(i / steps);
        return { x, y, z, r: 0.032 };
      }),
      sides,
    );
    // Each vertex rides at the station it is nearest.
    ropes.push(
      rigVerts(swag, (q) => {
        let best = 0;
        for (let i = 1; i <= steps; i++) if (v3dist(slung(i / steps), q) < v3dist(slung(best / steps), q)) best = i;
        return ride(best / steps);
      }),
    );
    for (let j = 0; j < 12; j++) {
      const u = (j + 0.5 + (rng() - 0.5) * 0.8) / 12;
      const L = (0.2 + rng() * 0.14) * (coarse ? 1.5 : 1);
      const turn = rng() * Math.PI * 2;
      const fall = 0.8 + rng() * 0.5;
      const fresh = rng() < 0.3;
      if (coarse && j % 2 === 1) continue;
      hangLeaf(slung(u), turn, fall, L, ride(u), fresh);
    }
  }

  const put = (name: string, data: GeometryBuffer, material: typeof vineMat): void => {
    const part = new Part(name, data);
    part.parent = collar;
    part.material = material;
    marksSway(part, "frond");
  };
  put("liana-leaf-lit", sheetData(lit), leafLitMat);
  put("liana-leaf", sheetData(shade), leafMat);
  put("liana-vine", ropes[0].merge(ropes.slice(1)), vineMat);
  return collar;
}
