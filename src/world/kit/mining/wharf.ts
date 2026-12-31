/**
 * kit/mining/wharf.ts — buildWharf: a timber quay on piles, out from the shore over the ice, with
 * its cargo on it and a crane on rails. Part of the mining set: follows the contract in kit/core.ts.
 *
 * Local zero is the DECK, level with the shore along its +Z edge; the ice is out at -Z and
 * `WHARF_DROP` or so below. The piles are cut to the ground under each, so the generator owes it
 * a shore level with its back edge and nothing else.
 *
 * What it is FOR: the ice side of a flag that stands on the shore behind it. The deck is where the
 * flag is held from, on cargo set to be fought round; two flights come up to it off the ice, and
 * under it is a covered way from one end to the other, among the piles. That way is outside the
 * flag's ring, because a ring has no height and a man under the deck would hold it unseen.
 *
 * Nav budget: the ice, a flight or the deck, a box on it. The crane's portal is over every head and
 * is emitted last.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildCtx, type BuildParams, type Structure, courses, guardSpec, log, ALLOY, PITCH, ENAMEL, IRON, PLANK, RUST, TIMBER, WINDOW_LIGHT } from "../core";
import { type Boarding, SNOW, bar, boarding, handOver, icicles, railed } from "./boards";
import { CRANE_HALF, dockCrane } from "./dockCrane";
import { sacks } from "./goods";
import { RED } from "./shipHull";
import { bitts, container, crate, drums, ladder } from "./shipParts";

const X = 22;
const Z = 10.5;
/** From the deck to the ice, which its flights reach to. */
export const WHARF_DROP = 3.5;
const GRADE = 0.35;
const SLAB = 0.35;
/** The piles: how thick, and where their rows stand. The shore is under all that is behind them. */
const PILE = 0.46;
const ROWS = [-9.9, -5.2, -0.5];
/** The flights off the ice, along the deck. */
const STAIRS = [-15.5, 16.5];
/** The crane's middle. */
const CRANE = { x: 7.5, z: -5.6 };

export function buildWharf(mats: CelMaterialFactory, _p: BuildParams = {}, ctx?: BuildCtx): Structure {
  const b = new Build(mats, "wharf");
  const m = boarding(mulberry32(7717), TIMBER);
  const sb = m.shell.sb;
  const ground = (lx: number, lz: number): number => {
    if (!ctx) return lz > 9 ? 0 : -WHARF_DROP;
    const cos = Math.cos(ctx.rotY);
    const sin = Math.sin(ctx.rotY);
    return ctx.terrain.surfaceAt(ctx.x + lx * cos + lz * sin, ctx.z - lx * sin + lz * cos) - ctx.y;
  };

  // --- the deck, and the flights up to it ---------------------------------------------------
  const top = 0.05;
  b.block({ w: X * 2, h: SLAB, d: Z * 2, x: 0, y: top - SLAB / 2, z: 0, trodden: true });
  deck(m, top);
  for (const x of STAIRS) {
    b.flight({ x, w: 2.4, topZ: -Z, topY: top, run: WHARF_DROP / GRADE, rise: WHARF_DROP, dir: 1, steps: 14, color: ALLOY, drawn: false });
    ladder(m, x, 2.4, -Z, top, WHARF_DROP, GRADE, 1, false);
  }
  for (const s of ["-x", "+x"] as const) {
    const g = guardSpec(s, X, -3.5, 12, top);
    b.block(g);
    railed(m, false, g.x, -9.5, 2.5, top, g.h);
  }

  // --- what it stands on -------------------------------------------------------------------
  const under = top - SLAB;
  for (const z of ROWS) {
    for (let i = 0; i <= 8; i++) {
      const x = -X + 0.4 + (i * (X * 2 - 0.8)) / 8;
      const g = ground(x, z) - 0.4;
      if (under - g < 1) continue;
      b.block({ w: PILE, h: under - g, d: PILE, x, y: (under + g) / 2, z });
      log(m.shell.m(PITCH), [x, g, z], [x, under - 0.3, z], PILE / 2 + 0.03, 9);
      // Snow drawn up round its foot, and a knee up to the cap either way, over a man's head.
      courses(m.shell.m(SNOW), 9, i, [[0.85, g + 0.36], [0.5, g + 0.52], [0.24, g + 0.62]], 0, x, z);
      for (const s of [-1, 1]) {
        if (Math.abs(x + s * 1.2) < X) bar(m, [x, under - 0.85, z], [x + s * 0.75, under - 0.25, z], 0.14, PITCH);
      }
      if (z === ROWS[0]) fender(m, x, under);
    }
    sb.box(X * 2 - 0.1, 0.3, 0.36, 0, under - 0.15, z, PITCH);
  }
  // What is kept under it: the cover on the covered way.
  for (const [x, z, w, h, d] of [[-11, -7.4, 1.7, 1.3, 1.3], [1.5, -3.6, 1.5, 1.2, 1.7], [10.6, -7.6, 1.6, 1.3, 1.2]] as const) {
    const g = ground(x, z) - 0.05;
    b.block({ w, h, d, x, y: g + h / 2, z });
    crate(m, w, h, d, x, g, z, PLANK);
  }
  m.lay.sb.box(0.4, 0.08, 0.4, -5, under - 0.36, -7.4, IRON);
  m.glow.box(0.2, 0.14, 0.2, -5, under - 0.47, -7.4, WINDOW_LIGHT);
  b.light(WINDOW_LIGHT, 11, 1.1, 0, -5, under - 0.6, -7.4);

  // --- the cargo ------------------------------------------------------------------------------
  const solid = (w: number, h: number, d: number, x: number, z: number, draw: (m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number) => void): void => {
    b.block({ w, h, d, x, y: top + h / 2, z });
    draw(m, w, h, d, x, top, z);
  };
  solid(2.4, 2.5, 6, -8.4, -4.4, (n, w, h, d, x, y, z) => {
    container(n, w, h, d, x, y, z, RED);
    sb.box(w - 0.1, 0.16, d - 0.1, x, y + h + 0.07, z, SNOW);
  });
  solid(2.4, 2.5, 6, -1.2, 1.6, (n, w, h, d, x, y, z) => {
    container(n, w, h, d, x, y, z, ENAMEL);
    sb.box(w - 0.1, 0.13, d - 0.1, x, y + h + 0.055, z, SNOW);
  });
  solid(2.2, 1.25, 1.5, -13.6, 3.6, sacks);
  solid(2.2, 1.25, 1.5, -18.6, -3, sacks);
  solid(2.2, 1.25, 1.5, 6.4, 5.2, sacks);
  solid(1.7, 1.5, 1.7, -4.6, -7.6, (n, w, h, d, x, y, z) => crate(n, w, h, d, x, y, z, PLANK));
  solid(1.3, 1, 1.5, -3, -7.4, (n, w, h, d, x, y, z) => crate(n, w, h, d, x, y, z, TIMBER));
  solid(1.7, 1.5, 1.7, 14.2, 3, (n, w, h, d, x, y, z) => crate(n, w, h, d, x, y, z, PLANK));
  solid(2.9, 1.1, 1.2, 18.4, -2.6, (n, ...at) => drums(n)(...at));

  // --- the crane --------------------------------------------------------------------------------
  dockCrane(b, m, CRANE.x, top, CRANE.z);
  // Its rails, the length of the quay, let into the planks.
  for (const s of [-1, 1]) {
    const z = CRANE.z + s * CRANE_HALF.z;
    m.lay.sb.box(X * 2 - 0.6, 0.05, 0.34, 0, top + 0.015, z, PITCH);
    m.lay.sb.box(X * 2 - 0.6, 0.09, 0.08, 0, top + 0.045, z, RUST);
    for (const e of [-1, 1]) m.lay.sb.box(0.3, 0.5, 0.4, e * (X - 0.5), top + 0.25, z, RED);
  }
  handOver(m, b);
  return b;
}

/** Planks across the quay, some lifted, some new, and its edge. */
function deck(m: Boarding, top: number): void {
  const sb = m.shell.sb;
  sb.box(X * 2 - 0.08, SLAB - 0.05, Z * 2 - 0.08, 0, top - 0.05 - (SLAB - 0.05) / 2, 0, PITCH);
  const n = 110;
  const w = (X * 2) / n;
  for (let i = 0; i < n; i++) {
    const x = -X + (i + 0.5) * w;
    // Butted at a different beam each time, so no joint runs across the deck.
    const at = -Z + Z * 2 * [0.32, 0.66, 0.48][i % 3];
    for (const [a, c] of [[-Z, at], [at, Z]]) {
      const lift = m.rnd() < 0.08 ? 0.02 : 0;
      sb.box(w - 0.018, 0.05, c - a - 0.015, x, top - 0.025 + lift, (a + c) / 2, m.rnd() < 0.16 ? PLANK : TIMBER);
    }
  }
  // The string-piece a hull lies against: low enough to step on, broken where a flight comes up.
  const cuts = [-X, ...STAIRS.flatMap((x) => [x - 1.3, x + 1.3]), X];
  for (let i = 0; i < cuts.length; i += 2) {
    const [a, c] = [cuts[i], cuts[i + 1]];
    sb.box(c - a, 0.24, 0.32, (a + c) / 2, top + 0.12, -Z + 0.17, PITCH);
    sb.box(c - a - 0.2, 0.06, 0.24, (a + c) / 2, top + 0.26, -Z + 0.17, SNOW);
    icicles(m, "-z", Z + 0.02, a, c, top - SLAB, 0.6);
  }
  for (const x of [-20, -11, -5.5, 2, 12, 20.4]) bitts(m, x, top, -Z + 0.8);
}

/** A fender down the face of a pile: a baulk, and a tyre hung on a chain by it. */
function fender(m: Boarding, x: number, under: number): void {
  m.shell.sb.box(0.3, 2.1, 0.24, x, under - 0.6, -Z - 0.06, PITCH);
  const y = under - 0.75;
  const u = x + 0.95;
  if (u > X - 0.5 || STAIRS.some((s) => Math.abs(u - s) < 1.8)) return;
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    m.lay.sb.box(0.3, 0.2, 0.24, u + Math.cos(a) * 0.4, y + Math.sin(a) * 0.4, -Z - 0.08, IRON, { z: a + Math.PI / 2 });
  }
  bar(m, [u, y + 0.45, -Z - 0.08], [u, under + 0.2, -Z - 0.04], 0.05, RUST);
}
