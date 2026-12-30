/**
 * kit/mining/minerHouse.ts — buildMinerHouse: a company house for a miner's family. Painted
 * boards on a stone foot, a steep roof with a winter's snow on it, and a closed porch, which
 * is what keeps the cold out of a house this far north. Part of the mining set: follows the
 * contract in kit/core.ts.
 *
 * What it is FOR: a solid mass a street is walled with, and hard cover. The porch is part of
 * it: two inside corners a body can stand in, on an elevation that would else be flat.
 *
 * Its colliders are the body, the roof's slab at the eaves and the porch, and nothing drawn
 * after them adds one. Seeded off where it stands: its paint, the side its porch is on, which
 * windows are lit, and what is stood against it. It carries its foot down to the ground.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildCtx, type BuildParams, type Side, type Structure, streetSeed, BASALT, BASALT_PALE, IRON, PLANK, TEAK, TIMBER } from "../core";
import { type Pane, FALU, LEAF, LINING, SNOW, TRIM, boarded, boarding, chimney, drift, handOver, icicles, mullioned, sheeted, shutDoor, snowed } from "./boards";

/** What a mine company has in its paint store. The red is the mill's. */
export const HOUSE_PAINTS = [FALU, "#86693a", "#4c5f51", "#455a68", "#86693a"] as const;

/** The top of the stone foot, the wall's head, and how far the roof climbs over it. */
const FOOT = 0.5;
const HEAD = 3.7;
const RISE = 2.7;
const EAVE = 0.42;
const PORCH = { w: 2.1, d: 1.5, h: 2.75 };

export function buildMinerHouse(mats: CelMaterialFactory, p: BuildParams = {}, ctx?: BuildCtx): Structure {
  const b = new Build(mats, "minerHouse");
  const w = p.width ?? 7;
  const d = p.depth ?? 6;
  const rnd = mulberry32(streetSeed(w, d, HEAD, ctx));
  const hand = rnd() < 0.5 ? -1 : 1;
  const px = hand * (w / 2 - PORCH.w / 2 - 0.35);
  const pz = -d / 2 - PORCH.d / 2;

  // --- the masses ----------------------------------------------------------------
  b.block({ w, h: HEAD, d, x: 0, y: HEAD / 2, z: 0 });
  b.block({ w: PORCH.w, h: PORCH.h, d: PORCH.d, x: px, y: PORCH.h / 2, z: pz });
  b.block({ w: w + 0.7, h: 0.3, d: d + 0.7, x: 0, y: HEAD + 0.15, z: 0 });

  // --- the drawing ------------------------------------------------------------------
  const m = boarding(rnd, p.tint ?? HOUSE_PAINTS[Math.floor(rnd() * HOUSE_PAINTS.length)]);
  const sb = m.shell.sb;
  const ground = (lx: number, lz: number): number => {
    if (!ctx) return 0;
    const cos = Math.cos(ctx.rotY);
    const sin = Math.sin(ctx.rotY);
    return ctx.terrain.surfaceAt(ctx.x + lx * cos + lz * sin, ctx.z - lx * sin + lz * cos) - ctx.y;
  };
  let low = 0;
  for (const x of [-w / 2, 0, w / 2]) for (const z of [-d / 2 - PORCH.d, -d / 2, 0, d / 2]) low = Math.min(low, ground(x, z));
  low -= 0.35;

  // The walls' centre planes: `boarded` lays its leaf outside one.
  const fx = w / 2 - LEAF;
  const fz = d / 2 - LEAF;
  const pane = (u: number, y: number, pw: number, h: number): Pane => ({ u, y, w: pw, h });
  const front = [pane(-hand * w * 0.27, 2.05, 1.15, 1.35)];
  const back = [pane(-w * 0.26, 2.05, 1.15, 1.35), pane(w * 0.24, 2.05, 1.15, 1.35)];
  const gable = [pane(d * 0.2, 2.05, 1.05, 1.35), pane(-d * 0.2, 2.05, 1.05, 1.35)];
  const wall = (side: Side, plane: number, half: number, panes: readonly Pane[]): void => {
    boarded(m, side, plane, -half, half, FOOT, HEAD, [], panes, false);
    for (const q of panes) mullioned(m, side, plane, q, false);
  };
  wall("-z", fz, w / 2, front);
  wall("+z", fz, w / 2, back);
  wall("-x", fx, d / 2 - LEAF, rnd() < 0.5 ? gable : [gable[0]]);
  wall("+x", fx, d / 2 - LEAF, rnd() < 0.5 ? gable : [gable[1]]);
  for (const a of [-1, 1]) {
    for (const c of [-1, 1]) sb.box(0.24, HEAD - FOOT, 0.24, a * (w / 2 - 0.08), (HEAD + FOOT) / 2, c * (d / 2 - 0.08), TRIM);
  }
  // The stone foot, and a board over the joint.
  sb.box(w + 0.06, FOOT - low, d + 0.06, 0, (FOOT + low) / 2, 0, BASALT);
  sb.box(w + 0.16, 0.14, d + 0.16, 0, FOOT + 0.02, 0, TRIM);

  // The roof, its gables boarded up to it, and the snow on it.
  const crest = HEAD + RISE;
  const eave = HEAD + 0.12;
  const reach = d / 2 + EAVE;
  const long = w / 2 + 0.4;
  sheeted(m, -long, long, HEAD - 0.05, [[-reach, eave], [0, crest], [reach, eave]]);
  const attic = pane(0, HEAD + 0.95, 0.85, 1);
  for (const side of ["-x", "+x"] as const) {
    const plane = w / 2 + 0.05 - LEAF;
    const s = side === "+x" ? 1 : -1;
    for (let u = -d / 2 + 0.25; u < d / 2; u += 0.46) {
      const top = crest - ((crest - eave) * Math.abs(u)) / reach - 0.16;
      const from = Math.abs(u) < attic.w / 2 + 0.2 ? attic.y + attic.h / 2 + 0.2 : HEAD + 0.08;
      if (top - from > 0.1) sb.box(0.05, top - from, 0.07, s * (w / 2 + 0.075), (top + from) / 2, u, m.paint);
    }
    sb.onFace(side, plane, 0, HEAD, d + 0.1, 0.16, 0.07, LEAF + 0.04, TRIM);
    mullioned(m, side, plane, attic, false);
  }
  for (const s of [-1, 1]) {
    snowed(m, -long - 0.09, long + 0.09, [s * reach, eave], [0, crest], "x", 0.3);
    icicles(m, s < 0 ? "-z" : "+z", reach - 0.03, -long, long, eave - 0.08, 0.5);
  }
  chimney(m, -hand * w * 0.18, 0.3, crest - 0.9, crest + 1.05);

  // --- the porch: three boarded sides, a gable of its own, a door and a step --------
  const pt = PORCH.h - 0.45;
  const doorH = 1.95;
  const at = (side: Side): number => (side === "-z" ? -pz + PORCH.d / 2 - LEAF : side === "-x" ? -px + PORCH.w / 2 - LEAF : px + PORCH.w / 2 - LEAF);
  boarded(m, "-z", at("-z"), px - PORCH.w / 2, px + PORCH.w / 2, FOOT, pt, [], [pane(px, FOOT + doorH / 2, 1, doorH)], false);
  for (const side of ["-x", "+x"] as const) {
    const q = pane(pz - 0.1, 1.6, 0.6, 0.8);
    boarded(m, side, at(side), pz - PORCH.d / 2 + LEAF, pz + PORCH.d / 2, FOOT, pt, [], [q], false);
    mullioned(m, side, at(side), q, false);
  }
  shutDoor(m, "-z", at("-z"), px, FOOT, 0.95, doorH - 0.1, [PLANK, TEAK, "#4c5f51"][Math.floor(rnd() * 3)]);
  for (const a of [-1, 1]) sb.box(0.18, pt - FOOT, 0.18, px + a * (PORCH.w / 2 - 0.05), (pt + FOOT) / 2, pz - PORCH.d / 2 + 0.05, TRIM);
  sb.box(PORCH.w + 0.05, FOOT - low, PORCH.d, px, (FOOT + low) / 2 - 0.01, pz - 0.02, BASALT);
  const pe = PORCH.w / 2 + 0.28;
  const pz0 = pz - PORCH.d / 2 - 0.32;
  const pcrest = PORCH.h + 0.5;
  const line = [[px - pe, pt + 0.06], [px, pcrest], [px + pe, pt + 0.06]] as const;
  sheeted(m, pz0, -d / 2, pt - 0.04, line, "z");
  for (const i of [0, 2]) snowed(m, pz0 - 0.09, -d / 2, line[i], line[1], "z", 0.2);
  // Two steps up to it, swept, and a lamp over the door.
  sb.box(1.5, 0.3, 0.7, px, 0.12, pz - PORCH.d / 2 - 0.33, BASALT_PALE);
  sb.box(1.7, 0.28, 0.5, px, 0.0, pz - PORCH.d / 2 - 0.72, BASALT_PALE);
  sb.box(0.05, 0.05, 0.3, px, pt + 0.32, pz - PORCH.d / 2 - 0.42, IRON);
  m.glow.box(0.12, 0.13, 0.12, px, pt + 0.2, pz - PORCH.d / 2 - 0.5, "#ffd79a");

  // --- what a winter stands against a wall ---------------------------------------------
  const free = -hand;
  if (rnd() < 0.7) {
    // Skis and their sticks, by the window.
    const u = free * w * 0.06;
    for (let i = 0; i < 4; i++) sb.onFace("-z", fz, u + free * i * 0.13, 1.35, 0.075, 1.9 - (i > 1 ? 0.3 : 0), 0.03, LEAF + 0.12, i > 1 ? TIMBER : LINING, 0.05 * free);
  }
  if (rnd() < 0.75) {
    // Split birch under the back eave, a cord deep in snow.
    const side = rnd() < 0.5 ? -1 : 1;
    const x0 = side * w * 0.02;
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 9; i++) sb.box(0.17, 0.16, 0.28, x0 + side * (0.12 + i * 0.185 + (j % 2) * 0.05), 0.12 + j * 0.17, d / 2 + 0.15, i * 7 + j * 3 & 4 ? LINING : TIMBER, { z: rnd() * 0.5 - 0.25 }, 1 << 5);
    }
    sb.box(1.9, 0.1, 0.3, x0 + side * 0.92, 0.99, d / 2 + 0.15, SNOW);
  }
  if (rnd() < 0.5) {
    // A ladder on the roof, up to the stack.
    const x = -hand * w * 0.18 + 0.75;
    const len = Math.hypot(reach, crest - eave) - 0.5;
    const pitch = Math.atan2(crest - eave, reach);
    const [y, z] = [(eave + crest) / 2 + 0.42, reach / 2];
    for (const s of [-1, 1]) sb.box(0.07, 0.07, len, x + s * 0.22, y, z, TIMBER, { x: pitch });
    for (let i = 0; i < 9; i++) {
      const k = (i + 0.5) / 9 - 0.5;
      sb.box(0.42, 0.05, 0.05, x, y - Math.sin(pitch) * k * len, z + Math.cos(pitch) * k * len, TIMBER);
    }
  }
  drift(m, "+z", d / 2 + 0.03, -w / 2, w / 2, (u) => ground(u, d / 2 + 0.3), 0.8);
  drift(m, "-x", w / 2 + 0.03, -d / 2, d / 2, (u) => ground(-w / 2 - 0.3, u));
  drift(m, "+x", w / 2 + 0.03, -d / 2, d / 2, (u) => ground(w / 2 + 0.3, u));
  drift(m, "-z", d / 2 + 0.03, free > 0 ? px + PORCH.w / 2 : -w / 2, free > 0 ? w / 2 : px - PORCH.w / 2, (u) => ground(u, -d / 2 - 0.3));

  handOver(m, b);
  return b;
}
