/**
 * props/palm.ts — buildPalm: the date palm and its colours. Its fronds are laid
 * by `./frond.ts`. Part of the scatter set: follows the contract in `./index.ts`.
 */
import { CONFIG } from "../../config";
import type { CelMaterialFactory } from "../../shaders/CelShader";
import { Part } from "../parts";
import { mulberry32 } from "../rng";
import { marksSway, rigPhase } from "../sway";
import { layFrond } from "./frond";
import { type Flat, loft, newSheet, type Ring, type Sheet, sheetData, sheetFace, sheetVert } from "./geometry";

// Each is set against the DESERT rather than against the other trees in this
// set: a palm stands on bleached sand under a bleached sky, so its bole has to
// be darker than the ground and its crown the one living green in the country.
// That green is a GREY one, a date palm's leaf wearing a bloom of wax: at a
// broadleaf's saturation two hundred of them turn the desert into a park.
const PALM_BARK = "#6d5c44";
// The cut ends of old stalks, weathered paler than the fibre between them.
const PALM_STUB = "#84704f";
const FROND = "#4c6040";
const FROND_LIT = "#728556";
// The skirt: last year's fronds, dried to straw where they hang.
const FROND_DRY = "#94794c";
// Ripening dates: the one warm note in the crown, and what says a palm is tended.
const DATE_FRUIT = "#8a5a2a";

/** What `buildPalm` takes from the region's shared stream (`./sharedDraws.ts`). */
export const PALM_SHARED_DRAWS = 1;

/** The share of a frond's leaflets its middle and its far drawing are laid with. */
const COARSE_PINNAE = [0.7, 0.25] as const;

/**
 * The date palm: a bole armoured in the stubs of its own cut fronds, a full
 * round head of stiff grey feathers standing out of it at every angle, a skirt
 * of dead ones hanging under that, and the dates. The only living tree on a
 * desert map.
 *
 * ## What it is FOR
 *
 * A palm's SILHOUETTE is a bare column with a burst at the top, so a grove of
 * them screens nothing at head height and everything at eight metres: you can
 * see a body through one the whole way across it, and you cannot see a roof
 * over one. That makes a grove a place worth crossing rather than a wall to
 * walk around, and it is why the trunks are the only part that stops anything.
 *
 * What about the shape is load-bearing rather than decorative:
 *
 * - **The collider is the BOLE only** (`PROP_BODIES`), and the bole stands
 *   PLUMB at its foot and leans by curving, so it is inside its box wherever a
 *   body or a level shot meets it. The lean is all in the upper half.
 * - **Nothing soft hangs below ~4 m**, the skirt's tips included, on a scale-1
 *   tree: more than twice the hit sphere's top, so nothing a round passes
 *   through hides anybody.
 * - **The fronds are RIGGED and the head is not** (`world/sway.ts`): each bends
 *   from its own root, buried in a head that never moves. The skirt and the
 *   dates hang still.
 *
 * What tells it from the jungle palm is the LEAF and the count: a date palm's
 * leaflets are stiff and stand up off the rib in a V (`fold` negative) where
 * the jungle's hang, and its crown is twice as many fronds, half as long,
 * going out all round it down past level — a ball and not a fountain.
 *
 * It takes ONE draw from the shared stream, its height, and everything else
 * from a stream seeded off that. `level` is how far off this drawing is for
 * (`CONFIG.graphics.culling.levels`): a coarser one takes the same draws, so
 * every frond leaves the same head on the same curve. The middle one keeps the
 * near bole whole, whose change would be seen coming in, and the far one's
 * fronds are one toothed blade each on a bare bole. `detail`
 * (`CONFIG.graphics.foliage`) is leaflets a side, each wider for there being
 * fewer.
 */
export function buildPalm(
  mats: CelMaterialFactory,
  rng: () => number,
  _sub: () => number = rng,
  detail = 1,
  level = 0,
): Part {
  const far = level > 1;
  const seed = rng();
  const own = mulberry32(Math.floor(seed * 4294967296) ^ 0x51d3a7c9);
  const height = 7.0 + seed * 1.3;

  // The bole's girth by height over the foot: a mat of roots at the sand, then
  // very nearly a column, which is what a palm's is. With the stubs on it is
  // inside the collider's 0.33 m half-width from 0.4 m up.
  const GIRTH: readonly Flat[] = [
    [-0.6, 0.42],
    [0, 0.38],
    [0.4, 0.28],
    [2.4, 0.25],
    [4.6, 0.24],
    [height - 0.7, 0.23],
    [height, 0.3],
  ];
  const leanTo = own() * Math.PI * 2;
  const lean = 0.15 + own() * 0.65;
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
    const w = lean * Math.pow(Math.max(0, h - 1) / (height - 1), 1.8);
    return { x: Math.cos(leanTo) * w, y: h, z: Math.sin(leanTo) * w, r };
  };
  const SIDES = far ? 5 : 8;
  const trunk = loft(
    "palm-trunk",
    // The far one is cut inside the near one, which casts for it, so it is
    // wider by the stubs it goes without.
    GIRTH.filter((_, i) => !far || (i !== 0 && i !== 3)).map(([h]) => {
      const b = bole(h);
      return { ...b, r: far ? b.r * 1.3 : b.r };
    }),
    SIDES,
  );
  trunk.material = mats.get(PALM_BARK);

  // The STUBS: every frond the tree ever dropped was cut, and what is left is
  // a lattice of them winding up the bole. Worn small toward the foot, where
  // they are oldest, and standing proud under the head.
  if (!far) {
    const stubs = newSheet();
    const ROUND = 6;
    const RISE = 0.34;
    const rows = Math.floor((height - 0.5) / RISE);
    for (let k = 0; k < rows * ROUND; k++) {
      const h = 0.35 + (k / ROUND) * RISE;
      const t = h / height;
      const b = bole(h);
      const th = (k + (own() - 0.5) * 0.24) * ((Math.PI * 2) / ROUND) * 1.0833;
      const half = 0.1 + own() * 0.02;
      const tall = 0.2 + t * 0.05;
      const proud = (0.03 + t * 0.045) * (0.8 + own() * 0.5);
      const at = (off: number, up: number, out: number): number => {
        const c = Math.sin(th + off / b.r);
        const s = Math.cos(th + off / b.r);
        return sheetVert(stubs, [b.x + c * (b.r + out), h + up, b.z + s * (b.r + out)], [c, 0, s]);
      };
      const foot = at(0, -tall, -0.01);
      const left = at(-half, 0, -0.01);
      const right = at(half, 0, -0.01);
      const head = at(0, 0.1, -0.01);
      const tip = at(0, 0.05, proud);
      sheetFace(stubs, foot, left, tip);
      sheetFace(stubs, foot, tip, right);
      sheetFace(stubs, left, head, tip);
      sheetFace(stubs, tip, head, right);
    }
    const lattice = new Part("palm-stubs", sheetData(stubs));
    lattice.parent = trunk;
    lattice.material = mats.get(PALM_STUB);
  }

  // The HEAD: the knot of stalk bases every frond leaves from. Unmarked, being
  // what buries their roots while they sway.
  const boss = loft(
    "palm-head",
    ([
      [height - 0.25, 0.24],
      [height + 0.1, 0.4],
      [height + 0.45, 0.3],
      [height + 0.7, 0.04],
    ] as const).map(([h, r]) => ({ ...bole(h), r })),
    far ? 5 : 7,
    Array.from({ length: 7 }, () => (own() - 0.5) * 0.3).slice(0, far ? 5 : 7),
  );
  boss.parent = trunk;
  boss.material = mats.get(PALM_BARK);

  const lit = newSheet();
  const shade = newSheet();
  const dry = newSheet();
  const pinnaeAt = (full: number): number =>
    level > 0
      ? Math.max(4, Math.round(full * Math.min(detail, COARSE_PINNAE[level - 1])))
      : Math.max(8, Math.round(full * detail));
  const raggedOf = (full: number): number[][] =>
    [0, 1].map(() => Array.from({ length: full }, () => (own() - 0.5) * 0.3));

  // The crown, youngest first: 0 stands up out of the middle, 1 has sunk well
  // past level. Turned by the golden angle, so no two lie over each other.
  const LEAFLETS = 20;
  const fronds = 26 + Math.floor(own() * 5);
  const turn = own() * Math.PI * 2;
  for (let k = 0; k < fronds; k++) {
    const age = k / (fronds - 1);
    const a = turn + k * 2.39996 + (own() - 0.5) * 0.3;
    const e0 = 1.3 - age * 1.65 + (own() - 0.5) * 0.16;
    const root = bole(height + 0.4 - age * 0.35);
    const len = 2.5 + Math.sin(Math.PI * (0.15 + 0.7 * age)) * 0.7 + own() * 0.35;
    const sheet = own() < 0.9 - age * 0.65 ? lit : shade;
    layFrond(
      {
        a,
        from: [root.x + Math.sin(a) * 0.12, root.y, root.z + Math.cos(a) * 0.12],
        stalk: 0.55 + own() * 0.2,
        len,
        e0,
        e1: e0 - 0.95 - own() * 0.35,
        curl: 1.5,
        // The far blade is whole where the near one is half sky, so it is narrower.
        W: len * (0.15 + own() * 0.025) * (far ? 0.84 : 1),
        fold: -0.35 + age * 0.3,
        roll: (own() - 0.5) * 0.5,
        twist: (own() < 0.5 ? -1 : 1) * (0.2 + own() * 0.5),
        phase: rigPhase(a, k + seed),
        pinnae: pinnaeAt(LEAFLETS),
        ragged: raggedOf(LEAFLETS),
        stalkR: [0.07, 0.038],
        sweep: 0.95,
        girth: 1.1,
        shingle: 0.5,
        level,
      },
      sheet,
    );
  }

  // The SKIRT: dead fronds nobody has climbed up to cut, folded down the bole.
  // A tended tree carries a few and a neglected one a petticoat. Turned over
  // (`roll` of a half turn) so the leaflets fall away from the bole.
  const DEAD_LEAFLETS = 12;
  const dead = 3 + Math.floor(own() * own() * 9);
  const deadTurn = own() * Math.PI * 2;
  for (let k = 0; k < dead; k++) {
    const a = deadTurn + (k / dead) * Math.PI * 2 + (own() - 0.5) * 0.7;
    const root = bole(height - own() * 0.3);
    const e0 = -0.7 - own() * 0.35;
    layFrond(
      {
        a,
        from: [root.x + Math.sin(a) * 0.15, root.y, root.z + Math.cos(a) * 0.15],
        stalk: 0.45,
        len: 1.7 + own() * 0.6,
        e0,
        e1: -1.5,
        curl: 0.7,
        W: 0.3,
        fold: 1.3,
        roll: Math.PI,
        twist: 0,
        pinnae: pinnaeAt(DEAD_LEAFLETS),
        ragged: raggedOf(DEAD_LEAFLETS),
        stalkR: [0.06, 0.03],
        sweep: 2,
        girth: 0.8,
        shingle: 0.45,
        level,
      },
      dry,
    );
  }

  const crown = (name: string, s: Sheet, hex: string, sways: boolean): void => {
    if (!s.indices.length) return;
    const part = new Part(name, sheetData(s));
    part.parent = trunk;
    part.material = sways ? mats.getTranslucent(hex, CONFIG.graphics.translucency.canopy) : mats.get(hex);
    if (sways) marksSway(part, "frond");
  };
  crown("palm-fronds-lit", lit, FROND_LIT, true);
  crown("palm-fronds", shade, FROND, true);
  crown("palm-skirt", dry, FROND_DRY, false);

  // The DATES: heavy bunches on stalks that arch out of the head and are
  // pulled straight down by what they carry. A palm in three bears none.
  const bunches = own() < 0.33 ? 0 : 2 + Math.floor(own() * 3);
  const fruitTurn = own() * Math.PI * 2;
  for (let k = 0; k < bunches; k++) {
    const a = fruitTurn + (k / bunches) * Math.PI * 2 + (own() - 0.5) * 0.8;
    const root = bole(height);
    const out = 0.62 + own() * 0.18;
    const long = 0.75 + own() * 0.35;
    const from = (reach: number, side: number, y: number, r: number): Ring => ({
      x: root.x + Math.sin(a) * reach + Math.cos(a) * side,
      y: root.y + y,
      z: root.z + Math.cos(a) * reach - Math.sin(a) * side,
      r,
    });
    // A spray of strands off one stalk, each strung thick with fruit and
    // hanging its own way: as one body it is a gourd.
    const strands = far ? 1 : 6;
    for (let j = 0; j < 6; j++) {
      const th = (j / 6) * Math.PI * 2 + own() * 0.6;
      const fall = long * (0.75 + own() * 0.35);
      if (j >= strands) continue;
      const wide = far ? 0 : 0.15;
      const u = Math.cos(th) * wide;
      const v = Math.sin(th) * wide;
      const girth = far ? 0.17 : 0.075;
      const strand = loft(
        `palm-dates${k}`,
        [
          from(out * 0.8, 0, 0.12, 0.025),
          from(out + u * 0.5, v * 0.5, -0.08, 0.03),
          from(out + u, v, -0.08 - fall * 0.35, girth),
          from(out + u * 1.15, v * 1.15, -0.08 - fall * 0.8, girth * 0.9),
          from(out + u * 1.1, v * 1.1, -0.08 - fall, 0.01),
        ],
        far ? 4 : 5,
      );
      strand.parent = trunk;
      strand.material = mats.get(DATE_FRUIT);
    }
    if (far) continue;
    const arm = loft(
      `palm-date-stalk${k}`,
      [from(0.2, 0, 0.05, 0.035), from(out * 0.8, 0, 0.12, 0.03), from(out, 0, -0.08, 0.03)],
      4,
    );
    arm.parent = trunk;
    arm.material = mats.get(DATE_FRUIT);
  }
  return trunk;
}
