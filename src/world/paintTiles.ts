/**
 * paintTiles.ts — The hand-painted marks a wall, a beam or a roof wears close
 * to: one tile a kind of surface, drawn with a brush and a pen on a canvas.
 * Owns: how each kind is painted (`PAINTERS`), how many metres its tile spans
 * (`PAINT_METRES`), and `paintTiles`, the canvases in the kinds' order.
 * Invariants: a tile holds MARKS and no colour — red where the brush went over
 * darker, green where it went lighter, blue where a pen drew a line, black where
 * the surface is left alone, which is most of it. The shader cuts each at its
 * half, so an edge is a drawn edge at any distance and a soft one here is
 * wasted. Every tile meets itself at its edges (`Tile.stamp`). Its `y` is UP the
 * wall. Same marks on every load (`mulberry32`).
 *
 * **Few marks, and each one something that happened to the wall**: a trowel's
 * pass, a check in a beam, a chip off an arris, a dribble under a form's joint.
 * Noise at the same strength reads as camouflage, and streaks with no ends read
 * as brushed metal. A mark has a shape, an end and a reason to be there.
 *
 * Never: touches a GPU (`TextureMaker.layers` makes the texture of them) or
 * draws a grid that the geometry already models: a builder's own joints and
 * courses are its own.
 * Contract: `docs/rendering.md`, "The paintwork".
 */
import { newCanvas } from "../render/TextureMaker";
import { mulberry32 } from "./rng";
import type { PaintedKind } from "./surfaceKinds";
import { SURFACE_KINDS } from "./surfaceKinds";

/** Texels a side. */
const SIZE = 512;

/** Metres a tile spans, along and up. */
export const PAINT_METRES: Record<PaintedKind, readonly [number, number]> = {
  plaster: [3, 3],
  timber: [2.4, 1.2],
  stone: [1.6, 1.6],
  brick: [1.8, 1.8],
  concrete: [3.6, 3.6],
  mud: [3.6, 3.6],
  clay: [3.6, 3.6],
  metal: [1.6, 1.6],
  thatch: [1.6, 1.6],
  tile: [1.6, 1.6],
  slate: [1.6, 1.6],
  bark: [1.2, 2.4],
  cloth: [0.8, 0.8],
  canvas: [0.64, 0.64],
  leather: [0.32, 0.32],
  gunmetal: [0.4, 0.4],
  polymer: [0.4, 0.4],
  gunstock: [0.5, 0.25],
  armour: [2.4, 2.4],
  steel: [1.2, 1.2],
  rubber: [1.2, 1.2],
};

/**
 * The kinds whose tile has nothing over its edges, so each repeat of it can be
 * turned over (`celSurface`'s `painted`). The rest are courses and grain, which
 * run on.
 */
export const LOOSE_TILES: ReadonlySet<PaintedKind> = new Set([
  "plaster", "stone", "mud", "clay", "metal", "tile", "slate", "cloth", "leather", "gunmetal", "polymer",
  "armour", "steel", "rubber",
] as const);

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Point = readonly [number, number];

const DARK = "#f00";
const LIGHT = "#0f0";
const LINE = "#00f";

/** A canvas being painted, in METRES, wrapped. */
class Tile {
  readonly rnd: () => number;

  constructor(
    private readonly ctx: Ctx,
    readonly w: number,
    readonly h: number,
    seed: number,
    /** Drop a mark that would cross an edge, where the rest run on round it. */
    private readonly loose: boolean,
  ) {
    this.rnd = mulberry32(seed);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, SIZE, SIZE);
    // Marks in different inks lie over each other without covering each other.
    ctx.globalCompositeOperation = "lighter";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
  }

  between(a: number, b: number): number {
    return a + (b - a) * this.rnd();
  }

  /** A closed shape through `points`, drawn wherever the tile's repeat shows it. */
  fill(points: readonly Point[], ink: string): void {
    this.stamp(points, (ctx, px) => {
      ctx.fillStyle = ink;
      ctx.beginPath();
      px.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fill();
    });
  }

  /** A pen line along `points`, `width` metres at its middle and drawn out thin at both ends. */
  pen(points: readonly Point[], width: number, ink = LINE): void {
    const left: Point[] = [];
    const right: Point[] = [];
    const n = points.length;
    points.forEach(([x, y], i) => {
      const [ax, ay] = points[Math.max(0, i - 1)];
      const [bx, by] = points[Math.min(n - 1, i + 1)];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const t = i / (n - 1);
      const half = (width / 2) * Math.min(1, 0.25 + 3 * Math.min(t, 1 - t)) * this.between(0.75, 1.25);
      left.push([x - ((by - ay) / l) * half, y + ((bx - ax) / l) * half]);
      right.push([x + ((by - ay) / l) * half, y - ((bx - ax) / l) * half]);
    });
    this.fill([...left, ...right.reverse()], ink);
  }

  /** One pass of a flat brush: `len` by `wide`, laid at `angle`, its ends ragged where the bristles left it. */
  dab(x: number, y: number, len: number, wide: number, angle: number, ink: string, bend = 0): void {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const at = (u: number, v: number): Point => {
      const k = v + bend * len * (0.25 - (u / len) ** 2);
      return [x + u * c - k * s, y + u * s + k * c];
    };
    const points: Point[] = [];
    const side = 7;
    for (let i = 0; i <= side; i++) points.push(at((i / side - 0.5) * len, (wide / 2) * this.between(0.82, 1.08)));
    const teeth = Math.max(2, Math.round(this.between(3, 5)));
    for (let i = 1; i < teeth * 2; i++) points.push(at(len * (0.5 + (i % 2 ? 0.02 : 0.13) * this.between(0.3, 1.3)), (wide / 2) * (1 - i / teeth)));
    for (let i = side; i >= 0; i--) points.push(at((i / side - 0.5) * len, -(wide / 2) * this.between(0.82, 1.08)));
    for (let i = 1; i < teeth * 2; i++) points.push(at(-len * (0.5 + (i % 2 ? 0.02 : 0.1) * this.between(0.3, 1.3)), -(wide / 2) * (1 - i / teeth)));
    this.fill(points, ink);
  }

  /** A chip: a flake with straight broken edges, `r` across, `long` times that along `angle`. */
  chip(x: number, y: number, r: number, ink: string, long = 1.5, angle = this.between(0, Math.PI)): void {
    const n = 5 + Math.floor(this.rnd() * 3);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const turn = this.between(0, 2);
    this.fill(
      Array.from({ length: n }, (_, i): Point => {
        const a = ((i + this.between(-0.3, 0.3)) / n) * Math.PI * 2 + turn;
        const u = Math.cos(a) * r * long * this.between(0.7, 1.1);
        const v = Math.sin(a) * r * this.between(0.7, 1.1);
        return [x + u * c - v * s, y + u * s + v * c];
      }),
      ink,
    );
  }

  /** A crack from (`x`, `y`): it wanders, turns sharply now and then, and may throw a branch. */
  crack(x: number, y: number, len: number, angle: number, width: number, branch = 0.35): void {
    const points: Point[] = [[x, y]];
    const step = Math.max(0.018, len / 16);
    let a = angle;
    for (let gone = 0; gone < len; gone += step) {
      a += this.between(-0.42, 0.42) + (angle - a) * 0.22;
      if (this.rnd() < 0.14) a += this.between(-0.9, 0.9);
      x += Math.cos(a) * step;
      y += Math.sin(a) * step;
      points.push([x, y]);
      if (this.rnd() < branch * (step / len) * 3 && len > 0.12) {
        this.crack(x, y, len * this.between(0.25, 0.5), a + (this.rnd() < 0.5 ? -1 : 1) * this.between(0.6, 1.1), width * 0.75, 0);
      }
    }
    this.pen(points, width);
  }

  /** Draws `points` at every repeat of the tile they reach into. */
  private stamp(points: readonly Point[], draw: (ctx: Ctx, px: Point[]) => void): void {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [x, y] of points) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    if (this.loose && (x0 < 0 || y0 < 0 || x1 > this.w || y1 > this.h)) return;
    const kx = SIZE / this.w;
    const ky = SIZE / this.h;
    for (let i = Math.floor(x0 / this.w); i <= Math.floor(x1 / this.w); i++) {
      for (let j = Math.floor(y0 / this.h); j <= Math.floor(y1 / this.h); j++) {
        draw(this.ctx, points.map(([x, y]): Point => [(x - i * this.w) * kx, (y - j * this.h) * ky]));
      }
    }
  }
}

/** `n` places on a jittered lattice, so that no two marks crowd and none line up. */
function places(t: Tile, n: number, m: number): Point[] {
  const out: Point[] = [];
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < n; i++) {
      out.push([((i + 0.5 * (j % 2) + t.between(0.1, 0.9)) / n) * t.w, ((j + t.between(0.1, 0.9)) / m) * t.h]);
    }
  }
  return out;
}

// Mud laid on by hand: the palm's long sweeps, chopped straw, one long
// shrinkage crack that goes where it likes, and a corner of the coat gone.
function mud(t: Tile): void {
  for (const [x, y] of places(t, 4, 4)) {
    const a = t.between(-0.35, 0.35);
    const ink = t.rnd() < 0.5 ? DARK : LIGHT;
    const len = t.between(0.4, 0.95);
    t.dab(x, y, len, t.between(0.08, 0.17), a, ink, t.between(-0.12, 0.12));
    if (t.rnd() < 0.4) t.dab(x + t.between(-0.15, 0.15), y - t.between(0.12, 0.17), len * 0.6, t.between(0.025, 0.045), a, ink);
  }
  for (let i = 0; i < 80; i++) {
    const [x, y, a] = [t.between(0, t.w), t.between(0, t.h), t.between(0, Math.PI)];
    const l = t.between(0.022, 0.055);
    t.pen([[x, y], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5], [x + Math.cos(a + 0.2) * l, y + Math.sin(a + 0.2) * l]], 0.0095, i % 3 ? LIGHT : DARK);
  }
  t.crack(0.7, 3.2, 1.5, -1.3, 0.016, 0.8);
  t.crack(2.35, 0.7, 0.9, 0.5, 0.013, 0.5);
  t.crack(2.9, 2.9, 0.45, 2.8, 0.012, 0);
  const [x, y] = [1.95, 1.8];
  t.chip(x, y, 0.13, DARK, 1.6, 0.2);
  t.chip(x + 0.2, y - 0.09, 0.045, DARK, 1.4);
  t.pen([[x - 0.2, y + 0.04], [x - 0.1, y + 0.125], [x + 0.06, y + 0.14], [x + 0.2, y + 0.1]], 0.015);
}

/** Slate and fired tile: a face scaled off here, a corner gone there, lichen. */
function scaled(t: Tile): void {
  for (const [x, y] of places(t, 4, 5)) {
    const ink = t.rnd() < 0.55 ? LIGHT : DARK;
    t.chip(x, y, t.between(0.02, 0.05), ink, t.between(1.3, 2.2), t.between(-0.4, 0.4));
    if (t.rnd() < 0.45) for (let i = 0; i < 3; i++) t.chip(x + t.between(-0.08, 0.08), y + t.between(-0.08, 0.08), t.between(0.007, 0.013), ink, 1.1);
  }
  for (let i = 0; i < 6; i++) {
    const [x, y] = [t.between(0, t.w), t.between(0, t.h)];
    t.pen([[x, y], [x + 0.05, y + t.between(-0.02, 0.02)], [x + t.between(0.09, 0.15), y + t.between(-0.04, 0.04)]], 0.0065);
  }
}

const PAINTERS: Record<PaintedKind, (t: Tile) => void> = {
  // The float's passes, long and nearly level, two or three together where the
  // hand went back over it; a hairline or two; and a patch blown, its lip drawn.
  plaster(t) {
    for (const [x, y] of places(t, 3, 4)) {
      const ink = t.rnd() < 0.5 ? LIGHT : DARK;
      const a = t.between(-0.22, 0.22);
      const len = t.between(0.45, 0.95);
      const wide = t.between(0.07, 0.15);
      t.dab(x, y, len, wide, a, ink, t.between(-0.1, 0.1));
      if (t.rnd() < 0.6) t.dab(x + t.between(-0.2, 0.2), y - wide * 0.5 - t.between(0.05, 0.09), len * t.between(0.4, 0.8), wide * 0.35, a + t.between(-0.06, 0.06), ink);
    }
    t.crack(0.42, 2.72, 1.15, -1.15, 0.013);
    t.crack(2.2, 0.35, 0.8, 0.75, 0.011);
    t.crack(1.45, 1.75, 0.42, 0.1, 0.009);
    const [x, y] = [2.4, 2.15];
    t.chip(x, y, 0.085, DARK, 1.7, 0.4);
    t.chip(x + 0.12, y - 0.075, 0.03, DARK);
    t.chip(x - 0.15, y + 0.05, 0.018, DARK);
    t.pen([[x - 0.13, y + 0.03], [x - 0.05, y + 0.095], [x + 0.06, y + 0.1], [x + 0.15, y + 0.085]], 0.012);
  },

  // Grain the length of the board, each line with its own ends; a knot the
  // grain goes round; a check or two opened along it.
  timber(t) {
    const knots = [[0.62, 0.33], [1.86, 0.88]] as const;
    const round = (x: number, y: number): number => {
      let off = 0;
      for (const [kx, ky] of knots) {
        for (const wrap of [-t.h, 0, t.h]) {
          const dy = y - (ky + wrap);
          off += Math.sign(dy || 1) * 0.038 * Math.exp(-(((x - kx) / 0.13) ** 2) - Math.abs(dy) / 0.07);
        }
      }
      return off;
    };
    const rows = 26;
    for (let i = 0; i < rows; i++) {
      const y = ((i + t.between(0.2, 0.8)) / rows) * t.h;
      let x = t.between(0, 0.9);
      const end = x + t.w - t.between(0.15, 0.7);
      while (x < end) {
        const len = Math.min(end - x, t.between(0.35, 1.25));
        const wave = t.between(0, 6);
        const points = Array.from({ length: 14 }, (_, k): Point => {
          const px = x + (len * k) / 13;
          return [px, y + 0.006 * Math.sin(px * 3.1 + wave) + round(((px % t.w) + t.w) % t.w, y)];
        });
        const what = t.rnd();
        if (what < 0.42) t.pen(points, t.between(0.0045, 0.008));
        else if (what < 0.75) t.pen(points, t.between(0.012, 0.028), DARK);
        else t.pen(points, t.between(0.01, 0.024), LIGHT);
        x += len + t.between(0.08, 0.5);
      }
    }
    for (const [x, y] of knots) {
      const ring = (r: number): Point[] =>
        Array.from({ length: 15 }, (_, k): Point => [x + Math.cos((k / 14) * 6.4) * r * 1.6, y + Math.sin((k / 14) * 6.4) * r]);
      t.fill(ring(0.017).slice(0, 14), DARK);
      t.pen(ring(0.019), 0.007);
      t.pen(ring(0.032), 0.005);
    }
    t.pen([[1.05, 0.61], [1.3, 0.613], [1.55, 0.605], [1.72, 0.609]], 0.013);
    t.pen([[2.1, 0.12], [2.3, 0.117], [2.52, 0.123]], 0.011);
  },

  // What the mason left: tooling, in short ticks laid side by side; pits; a flake
  // off here and there; the odd hairline. A flake in every hand's breadth is
  // petals on a pavement.
  stone(t) {
    for (const [x, y] of places(t, 3, 4)) {
      const a = t.between(0.75, 1.25);
      const ink = t.rnd() < 0.6 ? DARK : LIGHT;
      const n = 3 + Math.floor(t.rnd() * 4);
      for (let i = 0; i < n; i++) {
        const l = t.between(0.03, 0.065);
        const ox = x + i * t.between(0.02, 0.028);
        const oy = y + t.between(-0.008, 0.008);
        t.pen([[ox, oy], [ox + Math.cos(a) * l * 0.5, oy + Math.sin(a) * l * 0.5], [ox + Math.cos(a) * l, oy + Math.sin(a) * l]], 0.008, ink);
      }
    }
    for (const [x, y] of places(t, 2, 2)) {
      for (let i = 0; i < 5; i++) t.chip(x + t.between(-0.12, 0.12), y + t.between(-0.09, 0.09), t.between(0.005, 0.01), DARK, 1.15);
    }
    for (const [x, y] of [[0.42, 0.5], [1.18, 1.2]] as const) {
      t.chip(x, y, t.between(0.035, 0.05), DARK, 1.5, 0.5);
      t.pen([[x - 0.05, y + 0.02], [x, y + 0.05], [x + 0.055, y + 0.045]], 0.0075);
    }
    t.crack(0.25, 1.3, 0.5, -0.7, 0.008, 0.6);
    t.crack(1.15, 0.35, 0.34, 0.9, 0.007, 0);
  },

  // Brickwork SUGGESTED: a few bricks drawn where the eye lands, a few burnt
  // darker or fired paler, and the wall left to say the rest.
  brick(t) {
    const bw = 0.225;
    const bh = 0.075;
    const cols = Math.round(t.w / bw);
    const rows = Math.round(t.h / bh);
    const patches = places(t, 2, 3).map(([x, y]) => [x, y, t.between(0.2, 0.34)] as const);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = (i + 0.5 * (j % 2)) * bw;
        const y = j * bh;
        const drawn = patches.some(([px, py, r]) => {
          const dx = Math.abs(((x + bw / 2 - px + t.w * 1.5) % t.w) - t.w / 2);
          const dy = Math.abs(((y + bh / 2 - py + t.h * 1.5) % t.h) - t.h / 2);
          return Math.hypot(dx, dy * 1.5) < r * t.between(0.75, 1.15);
        });
        const inset = 0.007;
        const face: Point[] = [
          [x + inset + t.between(0, 0.004), y + inset],
          [x + bw - inset, y + inset + t.between(0, 0.004)],
          [x + bw - inset - t.between(0, 0.004), y + bh - inset],
          [x + inset, y + bh - inset - t.between(0, 0.004)],
        ];
        const tone = t.rnd();
        if (tone < (drawn ? 0.3 : 0.075)) t.fill(face, DARK);
        else if (tone > (drawn ? 0.74 : 0.95)) t.fill(face, LIGHT);
        if (!drawn) continue;
        t.pen([[x + 0.004, y], [x + bw * 0.5, y + t.between(-0.002, 0.002)], [x + bw - 0.004, y]], 0.0085);
        if (t.rnd() < 0.85) t.pen([[x, y + 0.004], [x + t.between(-0.002, 0.002), y + bh * 0.5], [x, y + bh - 0.004]], 0.0085);
      }
    }
  },

  // The boards of the form it was cast in, a tie hole, blowholes in clusters, and
  // what has run down it since.
  concrete(t) {
    for (const y of [0.06, 1.26, 2.46]) {
      for (let x = t.between(0, 0.3); x < t.w; ) {
        const len = t.between(0.4, 1.3);
        t.pen([[x, y], [x + len * 0.5, y + t.between(-0.003, 0.003)], [x + len, y]], 0.013);
        x += len + t.between(0.05, 0.55);
      }
    }
    // The ties' holes: `wgsl/celWall.ts` cuts them at these same places.
    for (const [x, y] of [[0.6, 0.66], [2.4, 0.66], [1.5, 1.86], [3.3, 1.86], [0.6, 3.06], [2.4, 3.06]] as const) {
      t.chip(x, y, 0.021, DARK, 1, 0);
      if (t.rnd() < 0.7) t.dab(x + 0.004, y - 0.17, t.between(0.18, 0.34), t.between(0.012, 0.024), Math.PI / 2, DARK);
    }
    for (let i = 0; i < 9; i++) {
      const x = t.between(0, t.w);
      const top = [1.25, 2.45, 3.65][i % 3];
      const len = t.between(0.25, 0.8);
      const ink = i % 3 === 2 ? LIGHT : DARK;
      t.dab(x, top - len / 2, len, t.between(0.03, 0.08), Math.PI / 2, ink);
      t.dab(x + t.between(0.05, 0.09), top - len * 0.32, len * 0.5, t.between(0.012, 0.025), Math.PI / 2, ink);
    }
    for (const [x, y] of places(t, 3, 3)) {
      for (let i = 0; i < 6; i++) t.chip(x + t.between(-0.16, 0.16), y + t.between(-0.12, 0.12), t.between(0.006, 0.013), DARK, 1.1);
    }
    t.crack(2.9, 2.35, 0.9, -1.4, 0.011);
  },

  mud,
  clay: mud,

  // Rubbed along the way it is handled: scratches in families, a dint, a run.
  metal(t) {
    for (const [x, y] of places(t, 3, 4)) {
      const a = t.between(-0.3, 0.3) + (t.rnd() < 0.3 ? 0.9 : 0);
      const n = 2 + Math.floor(t.rnd() * 3);
      for (let i = 0; i < n; i++) {
        const l = t.between(0.05, 0.2);
        const ox = x + t.between(-0.04, 0.04);
        const oy = y + i * t.between(0.012, 0.022);
        t.pen([[ox, oy], [ox + Math.cos(a) * l * 0.5, oy + Math.sin(a) * l * 0.5], [ox + Math.cos(a) * l, oy + Math.sin(a) * l]], 0.0055, LIGHT);
      }
      if (t.rnd() < 0.5) t.chip(x + 0.12, y + 0.1, t.between(0.012, 0.03), DARK, 1.6);
    }
    for (let i = 0; i < 4; i++) t.dab(t.between(0, t.w), t.between(0, t.h), t.between(0.12, 0.3), t.between(0.012, 0.03), Math.PI / 2, DARK);
  },

  // Straw laid down the slope in short lengths, in loose courses.
  thatch(t) {
    for (const [x, y] of places(t, 15, 9)) {
      const l = t.between(0.09, 0.21);
      const lean = t.between(-0.13, 0.13);
      const points: Point[] = [[x, y], [x + lean * l * 0.4, y - l * 0.5], [x + lean * l, y - l]];
      const what = t.rnd();
      if (what < 0.4) t.pen(points, t.between(0.006, 0.01));
      else t.pen(points, t.between(0.012, 0.024), what < 0.72 ? LIGHT : DARK);
    }
  },

  tile: scaled,
  slate: scaled,

  // Furrows up the trunk that open, close and fork, a ridge lit beside each.
  bark(t) {
    const cols = 9;
    for (let i = 0; i < cols; i++) {
      let y = t.between(0, 0.4);
      const end = y + t.h - 0.1;
      while (y < end) {
        const l = Math.min(end - y, t.between(0.28, 0.75));
        const x = ((i + t.between(0.25, 0.75)) / cols) * t.w;
        const sway = t.between(-0.05, 0.05);
        const points = Array.from({ length: 9 }, (_, k): Point => {
          const f = k / 8;
          return [x + sway * Math.sin(f * 3.1) + t.between(-0.006, 0.006), y + l * f];
        });
        t.pen(points, t.between(0.013, 0.026));
        if (t.rnd() < 0.75) t.pen(points.slice(1, 8).map(([px, py]): Point => [px + 0.026, py]), t.between(0.012, 0.022), t.rnd() < 0.7 ? LIGHT : DARK);
        if (t.rnd() < 0.45) {
          const [px, py] = points[4];
          const d = t.rnd() < 0.5 ? -1 : 1;
          t.pen([[px, py], [px + d * 0.03, py + 0.06], [px + d * 0.045, py + 0.14]], 0.012);
        }
        y += l + t.between(0.04, 0.16);
      }
    }
  },

  // Folds: the hollow brushed in long and tapering, a pen down its deep side, the
  // ridge beside it caught by the light; and the dust of lying down in it.
  cloth(t) {
    for (const [x, y] of places(t, 3, 4)) {
      const a = t.between(-0.55, 0.55) + (t.rnd() < 0.3 ? 1.2 : 0);
      const len = t.between(0.11, 0.24);
      const bow = t.between(-0.03, 0.03);
      const along = (k: number, off: number): Point => {
        const u = (k - 0.5) * len;
        const v = bow * (1 - (2 * k - 1) ** 2) + off;
        return [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)];
      };
      const line = (off: number, from = 0, to = 1): Point[] => Array.from({ length: 9 }, (_, i) => along(from + ((to - from) * i) / 8, off));
      t.pen(line(0), t.between(0.016, 0.028), DARK);
      if (t.rnd() < 0.7) t.pen(line(-0.006, 0.1, 0.8), 0.0045);
      if (t.rnd() < 0.7) t.pen(line(t.between(0.017, 0.022), 0.15, 0.9), t.between(0.007, 0.013), LIGHT);
    }
    for (let i = 0; i < 4; i++) t.dab(t.between(0, t.w), t.between(0, t.h), t.between(0.08, 0.15), t.between(0.02, 0.045), t.between(-0.4, 0.4), LIGHT);
  },

  // Webbing in cells, a part begun on any (`entities/figure.ts`' `CELL`): a row of
  // stitches just inside two of its edges, and where it has been rubbed.
  canvas(t) {
    const cell = 0.32;
    for (let cx = 0; cx < 2; cx++) {
      for (let cy = 0; cy < 2; cy++) {
        const [x0, y0] = [cx * cell, cy * cell];
        for (let s = 0.006; s < cell - 0.012; s += 0.0135) {
          t.pen([[x0 + 0.005, y0 + s], [x0 + 0.005, y0 + s + 0.0045], [x0 + 0.005, y0 + s + 0.009]], 0.0032, LIGHT);
          t.pen([[x0 + s, y0 + 0.005], [x0 + s + 0.0045, y0 + 0.005], [x0 + s + 0.009, y0 + 0.005]], 0.0032, LIGHT);
        }
        for (let i = 0; i < 5; i++) {
          const [x, y] = [x0 + t.between(0.04, 0.27), y0 + t.between(0.04, 0.27)];
          const a = t.between(-0.6, 0.6);
          t.dab(x, y, t.between(0.03, 0.075), t.between(0.008, 0.02), a, t.rnd() < 0.55 ? LIGHT : DARK);
          if (t.rnd() < 0.4) t.pen([[x, y - 0.02], [x + 0.02, y - 0.022], [x + 0.045, y - 0.016]], 0.0035);
        }
      }
    }
  },

  // Leather gone at the creases: short bent folds in families, and the shine
  // where it is handled.
  leather(t) {
    for (const [x, y] of places(t, 4, 4)) {
      const a = t.between(-0.4, 0.4);
      const n = 1 + Math.floor(t.rnd() * 3);
      for (let i = 0; i < n; i++) {
        const l = t.between(0.012, 0.032);
        const [ox, oy] = [x + t.between(-0.004, 0.004), y + i * 0.0065];
        t.pen([[ox, oy], [ox + Math.cos(a) * l * 0.5, oy + Math.sin(a) * l * 0.5 + 0.0025], [ox + Math.cos(a) * l, oy + Math.sin(a) * l]], t.between(0.0014, 0.0026), i === 0 ? LINE : DARK);
      }
      if (t.rnd() < 0.6) t.dab(x + t.between(-0.03, 0.03), y - 0.02, t.between(0.015, 0.035), t.between(0.004, 0.009), a, LIGHT, 0.1);
    }
  },

  // Parkerised steel, carried: scratches in families the way it goes into a
  // rack, long and thin; the finish gone in small flakes.
  gunmetal(t) {
    for (const [x, y] of places(t, 3, 5)) {
      const a = t.between(-0.16, 0.16) + (t.rnd() < 0.2 ? 0.8 : 0);
      const n = 1 + Math.floor(t.rnd() * 3);
      for (let i = 0; i < n; i++) {
        const l = t.between(0.012, 0.055);
        const [ox, oy] = [x + t.between(-0.01, 0.01), y + i * t.between(0.003, 0.006)];
        t.pen([[ox, oy], [ox + Math.cos(a) * l * 0.5, oy + Math.sin(a) * l * 0.5], [ox + Math.cos(a) * l, oy + Math.sin(a) * l]], t.between(0.0011, 0.0019), LIGHT);
      }
      if (t.rnd() < 0.45) t.chip(x + t.between(-0.03, 0.03), y - 0.014, t.between(0.0018, 0.004), LIGHT, 1.6, a);
      if (t.rnd() < 0.35) t.dab(x, y + 0.022, t.between(0.02, 0.05), t.between(0.004, 0.009), a, DARK);
    }
  },

  // Moulded polymer: a scuff that turned it grey, a nick, a mark of the mould.
  polymer(t) {
    for (const [x, y] of places(t, 3, 4)) {
      const a = t.between(-0.7, 0.7);
      const what = t.rnd();
      if (what < 0.5) t.dab(x, y, t.between(0.014, 0.034), t.between(0.003, 0.007), a, LIGHT, t.between(-0.1, 0.1));
      else if (what < 0.8) t.dab(x, y, t.between(0.02, 0.05), t.between(0.005, 0.011), a, DARK);
      else t.pen([[x, y], [x + 0.008, y + 0.0015], [x + 0.017, y]], 0.0016);
    }
  },

  // A stock's wood, along the gun: broad bands of figure, dark and light, that
  // drift together the way a tree's rings do, and the fine dark grain between
  // them. No knot and no split: nobody cuts a stock from that plank.
  gunstock(t) {
    // One drift for the whole tile, whole waves of it a tile, so it runs on.
    const turn = (Math.PI * 2) / t.w;
    const drift = (x: number, y: number): number =>
      0.0075 * Math.sin(turn * x + 5 * Math.sin((y / t.h) * Math.PI * 2)) + 0.003 * Math.sin(turn * 2 * x + 2.1);
    const run = (y: number, from: number, len: number): Point[] =>
      Array.from({ length: 18 }, (_, k): Point => {
        const x = from + (len * k) / 17;
        return [x, y + drift(x, y)];
      });
    const bands = 9;
    for (let i = 0; i < bands; i++) {
      const y = ((i + t.between(0.15, 0.85)) / bands) * t.h;
      t.pen(run(y, t.between(0, t.w), t.between(0.2, 0.44)), t.between(0.005, 0.011), i % 3 === 1 ? LIGHT : DARK);
    }
    const grain = 34;
    for (let i = 0; i < grain; i++) {
      const y = ((i + t.between(0.1, 0.9)) / grain) * t.h;
      t.pen(run(y, t.between(0, t.w), t.between(0.05, 0.24)), t.between(0.0009, 0.0018), t.rnd() < 0.6 ? LINE : DARK);
    }
  },

  // A painted plate that has been driven through hedges and climbed on: rain that
  // ran down from a joint and dried, a scrape along the way it was going, paint
  // gone in a scatter of chips round a knock, and boots.
  armour(t) {
    for (const [x, y] of places(t, 5, 2)) {
      const len = t.between(0.3, 0.85);
      const wide = t.between(0.014, 0.034);
      const ink = t.rnd() < 0.7 ? DARK : LIGHT;
      t.dab(x, y, len, wide, Math.PI / 2, ink);
      if (t.rnd() < 0.6) t.dab(x + t.between(0.03, 0.06), y + len * 0.2, len * t.between(0.3, 0.6), wide * 0.6, Math.PI / 2, ink);
    }
    for (const [x, y] of places(t, 3, 4)) {
      const a = t.between(-0.14, 0.14) + (t.rnd() < 0.2 ? t.between(-0.7, 0.7) : 0);
      const n = 1 + Math.floor(t.rnd() * 3);
      for (let i = 0; i < n; i++) {
        const l = t.between(0.09, 0.42);
        const [ox, oy] = [x + t.between(-0.06, 0.06), y + i * t.between(0.018, 0.034)];
        t.pen([[ox, oy], [ox + Math.cos(a) * l * 0.5, oy + Math.sin(a) * l * 0.5 + t.between(-0.006, 0.006)], [ox + Math.cos(a) * l, oy + Math.sin(a) * l]], t.between(0.006, 0.011), LIGHT);
      }
    }
    for (const [x, y] of places(t, 3, 2)) {
      t.chip(x, y, t.between(0.018, 0.034), LIGHT, 1.7);
      for (let i = 0; i < 5; i++) t.chip(x + t.between(-0.13, 0.13), y + t.between(-0.09, 0.09), t.between(0.005, 0.012), LIGHT, 1.4);
    }
    for (let i = 0; i < 5; i++) t.dab(t.between(0.2, t.w - 0.2), t.between(0.1, t.h - 0.1), t.between(0.12, 0.26), t.between(0.04, 0.08), t.between(-0.5, 0.5), DARK, t.between(-0.15, 0.15));
  },

  // Steel with nothing on it, or what was on it gone: rust in blots that have
  // joined up, and bright where another part rubs it.
  steel(t) {
    for (const [x, y] of places(t, 4, 5)) {
      const r = t.between(0.018, 0.05);
      t.chip(x, y, r, DARK, 1.5);
      t.chip(x + r * 1.1, y - r * 0.5, r * 0.6, DARK, 1.3);
      if (t.rnd() < 0.5) t.dab(x, y - 0.09, t.between(0.06, 0.15), t.between(0.008, 0.016), Math.PI / 2, DARK);
    }
    for (const [x, y] of places(t, 4, 4)) {
      const a = t.between(-0.2, 0.2);
      const l = t.between(0.05, 0.16);
      t.pen([[x, y], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5], [x + Math.cos(a) * l, y + Math.sin(a) * l]], t.between(0.004, 0.009), LIGHT);
    }
  },

  // Rubber gone grey: scuffed along the way it rolls, cut by stones, cracked.
  rubber(t) {
    for (const [x, y] of places(t, 3, 5)) {
      const a = t.between(-0.3, 0.3);
      t.dab(x, y, t.between(0.06, 0.18), t.between(0.012, 0.032), a, t.rnd() < 0.7 ? LIGHT : DARK, t.between(-0.1, 0.1));
      if (t.rnd() < 0.4) t.chip(x + 0.05, y + 0.05, t.between(0.007, 0.014), DARK, 1.8);
    }
    for (let i = 0; i < 6; i++) t.crack(t.between(0.1, 1), t.between(0.1, 1), t.between(0.04, 0.1), t.between(0, 3), 0.005, 0);
  },
};

let made: (HTMLCanvasElement | OffscreenCanvas)[] | null = null;

/** The tiles, one a painted kind in `SURFACE_KINDS`' order without `none`. Painted once a session. */
export function paintTiles(): readonly (HTMLCanvasElement | OffscreenCanvas)[] {
  made ??= SURFACE_KINDS.slice(1).map((kind, i) => {
    const canvas = newCanvas(SIZE, SIZE);
    const [w, h] = PAINT_METRES[kind as PaintedKind];
    PAINTERS[kind as PaintedKind](new Tile(canvas.getContext("2d") as Ctx, w, h, 0x9a17 + i * 977, LOOSE_TILES.has(kind as PaintedKind)));
    return canvas;
  });
  return made;
}
