/**
 * wallRuns.ts — Where WATER RUNS down the world's walls and where SOOT goes up them: off
 * the two ends of whatever stands proud of one, here and there from its eave where a gutter
 * has failed, and over anything that burns beside it.
 * Owns: `WallBook` — every relief wall's NUMBER, its record, the runs down it and the cells a
 * pixel finds them by — and the one array of words the shader reads it all from (`words`).
 * Invariants: a ledge is found in the finished geometry and never declared, so a new builder's
 * sill has its runs with nothing said; no water runs where a roof stands over it (`dry`), so
 * none is indoors, where most of the soot is; every choice is a hash of where the thing stands, so a map is the same on
 * every load; the scatter's walls have a number and no runs, being laid in their own space.
 * Never: writes a vertex (`world/paintLayout.ts` writes the number); reads a builder, a
 * material or a colour; touches anything the authority reads.
 * Contract: `docs/rendering.md`, "The walls' relief".
 */
import { CONFIG } from "../config";
import { hash } from "./paintLayout";

const W = CONFIG.graphics.wallRelief.water;
const S = CONFIG.graphics.wallRelief.soot;

/** Bits of a record's last word: which cell is its first, how many across, how many up. */
export const ACROSS_BITS = 6;
export const UP_BITS = 8;
/** Bits of a cell's word: how many runs are in it, under which is the first. */
export const COUNT_BITS = 8;

/** Metres a side of the squares the walls are looked up by, over the ground. */
const NEAR = 4;

/** Whether a roof stands over the place a wall's face looks out on: `(x, y, z)`, facing `(nx, nz)`. */
export type Dry = (x: number, y: number, z: number, nx: number, nz: number) => boolean;

/** One wall, in its own ways: metres along it, and up. */
interface Wall {
  readonly left: number;
  readonly s0: number;
  readonly s1: number;
  readonly r0: number;
  readonly r1: number;
  /** Which way it faces, over the ground, and how far along that way it stands; null is no upright wall in its place. */
  readonly face: readonly [nx: number, nz: number, off: number] | null;
  /** The faces it was cut into, in its own ways. */
  readonly cut: readonly Cut[];
  runs: Run[];
}

/** One face of a wall: how far along it reaches, and up. */
interface Cut {
  readonly s0: number;
  readonly s1: number;
  readonly r0: number;
  readonly r1: number;
}

/** Something burning: the middle of its top, which way it lies over the ground and half of each breadth. */
export interface Fire {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ux: number;
  readonly uz: number;
  readonly long: number;
  readonly short: number;
}

/**
 * Metres from the wall's left end and its foot; how far down it goes, and how hard, under 2; and
 * which way along the wall is PAST the end it comes off, 0 for an eave's. SOOT is one with that
 * at 2: it goes UP, no further than `down`, and `hard` is half its breadth where it starts, metres.
 */
interface Run {
  readonly x: number;
  readonly y: number;
  readonly down: number;
  readonly hard: number;
  readonly past: -1 | 0 | 1 | 2;
}

/** The underside of something: its middle, its long way over the ground and half of each breadth. */
interface Ledge {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ux: number;
  readonly uz: number;
  readonly long: number;
  readonly short: number;
}

/** The front of something narrow and tall, a jamb or a post: its middle, half its breadth, its foot and its head, and its plane. */
interface Post {
  readonly x: number;
  readonly z: number;
  readonly half: number;
  readonly r0: number;
  readonly r1: number;
  readonly nx: number;
  readonly nz: number;
  readonly off: number;
}

/** The square a place is in, over the ground. */
const square = (x: number, z: number): number => Math.floor(x / NEAR) * 65536 + Math.floor(z / NEAR);

/** Files `what` under every square the way from one place to another goes through. */
function file<T>(into: Map<number, T[]>, what: T, x0: number, z0: number, x1: number, z1: number): void {
  // Cut where it crosses from one square to the next, and each piece asked at its middle.
  const cuts = [0, 1];
  for (const [from, to] of [[x0, x1], [z0, z1]]) {
    const last = Math.max(from, to);
    for (let line = Math.ceil(Math.min(from, to) / NEAR) * NEAR; line < last; line += NEAR) cuts.push((line - from) / (to - from));
  }
  cuts.sort((p, q) => p - q);
  for (let i = 1; i < cuts.length; i++) {
    if (i > 1 && cuts[i] === cuts[i - 1]) continue;
    const t = (cuts[i] + cuts[i - 1]) / 2;
    const at = square(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
    const there = into.get(at);
    if (there) there.push(what);
    else into.set(at, [what]);
  }
}

/**
 * What is filed within `reach` of a place, some of it twice where it is filed in two squares. What
 * stands proud of a wall stands in FRONT of it, so its own square may not be one of the wall's.
 */
function around<T>(from: ReadonlyMap<number, readonly T[]>, x: number, z: number, reach: number): readonly T[] {
  const [x0, x1] = [Math.floor((x - reach) / NEAR), Math.floor((x + reach) / NEAR)];
  const [z0, z1] = [Math.floor((z - reach) / NEAR), Math.floor((z + reach) / NEAR)];
  if (x0 === x1 && z0 === z1) return from.get(square(x, z)) ?? [];
  const all: T[] = [];
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) all.push(...(from.get(square(i * NEAR, j * NEAR)) ?? []));
  return all;
}

export class WallBook {
  private readonly walls: Wall[] = [];
  private readonly ledges: Ledge[] = [];
  private readonly posts = new Map<number, Post[]>();
  private readonly fires: Fire[] = [];

  /** Files a wall and hands back its number, from 1. `face` as `Wall.face`'s, `cut` as its own, which may still be added to. */
  wall(left: number, s0: number, s1: number, r0: number, r1: number, face: Wall["face"], cut: readonly Cut[]): number {
    this.walls.push({ left, s0, s1, r0, r1, face, cut, runs: [] });
    return this.walls.length;
  }

  /** Files something burning. */
  fire(fire: Fire): void {
    this.fires.push(fire);
  }

  /**
   * Files the level underside made of the two triangles at `I[first]`, if it is a rectangle a sill
   * could have. Asked of every underside in the map, so it makes nothing until one is kept.
   */
  ledge(P: ArrayLike<number>, I: ArrayLike<number>, first: number): void {
    let a = I[first] * 3;
    let b = I[first + 1] * 3;
    let c = I[first + 2] * 3;
    let ab = Math.hypot(P[b] - P[a], P[b + 2] - P[a + 2]);
    let bc = Math.hypot(P[c] - P[b], P[c + 2] - P[b + 2]);
    let ca = Math.hypot(P[a] - P[c], P[a + 2] - P[c + 2]);
    // The longest edge is the diagonal, whose middle is the rectangle's: turned until it is `ab`.
    if (bc > ab && bc >= ca) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
    else if (ca > ab && ca > bc) [a, b, c, ab, bc, ca] = [c, a, b, ca, ab, bc];
    const long = Math.max(bc, ca);
    const short = Math.min(bc, ca);
    if (short < W.proud[0] || long > W.long[1] || long < W.long[0]) return;
    const end = bc > ca ? b : a;
    this.ledges.push({
      x: (P[a] + P[b]) / 2,
      y: P[a + 1],
      z: (P[a + 2] + P[b + 2]) / 2,
      ux: (P[end] - P[c]) / long,
      uz: (P[end + 2] - P[c + 2]) / long,
      long: long / 2,
      short: short / 2,
    });
  }

  /**
   * Files the upright front made of the two triangles at `I[first]`, facing `(nx, nz)`, if it is
   * narrow enough to be a jamb: what butts against one sheds nothing there.
   */
  post(P: ArrayLike<number>, I: ArrayLike<number>, first: number, nx: number, nz: number): void {
    const a = I[first] * 3;
    const b = I[first + 1] * 3;
    const c = I[first + 2] * 3;
    const r0 = Math.min(P[a + 1], P[b + 1], P[c + 1]);
    const r1 = Math.max(P[a + 1], P[b + 1], P[c + 1]);
    if (r1 - r0 < 0.25) return;
    const [sa, sb, sc] = [P[a] * nz - P[a + 2] * nx, P[b] * nz - P[b + 2] * nx, P[c] * nz - P[c + 2] * nx];
    const s0 = Math.min(sa, sb, sc);
    const s1 = Math.max(sa, sb, sc);
    if (s1 - s0 > W.post) return;
    const off = P[a] * nx + P[a + 2] * nz;
    const s = (s0 + s1) / 2;
    const half = (s1 - s0) / 2;
    const [x, z] = [nx * off + nz * s, nz * off - nx * s];
    const [ex, ez] = [nz * (half + 0.1), -nx * (half + 0.1)];
    file(this.posts, { x, z, half, r0, r1, nx, nz, off }, x - ex, z - ez, x + ex, z + ez);
  }

  /** Whether the end of a ledge at `(x, y, z)`, standing `out` of a wall facing `(nx, nz)`, butts against something. */
  private butted(x: number, y: number, z: number, nx: number, nz: number, off: number, out: number): boolean {
    const s = x * nz - z * nx;
    return around(this.posts, x, z, W.proud[1]).some(
      (p) =>
        p.nx * nx + p.nz * nz > 0.995 &&
        y - 0.02 > p.r0 &&
        y - 0.02 < p.r1 &&
        p.off - off > out * 0.5 &&
        Math.abs(p.x * nz - p.z * nx - s) < p.half + 0.02,
    );
  }

  /** Lays the runs down every wall that has its place, and packs the lot for the shader. */
  words(dry: Dry): Uint32Array<ArrayBuffer> {
    const near = new Map<number, Wall[]>();
    for (const wall of this.walls) {
      if (!wall.face) continue;
      this.leaks(wall, dry);
      const [nx, nz, off] = wall.face;
      const [x, z] = [nx * off, nz * off];
      file(near, wall, x + nz * wall.s0, z - nx * wall.s0, x + nz * wall.s1, z - nx * wall.s1);
    }
    // The broadest first, so that of a sill of three mouldings it is the one that stands past
    // the others that sheds.
    this.ledges.sort((a, b) => b.long - a.long);
    // One that goes through its wall has its middle as far behind it as it is long.
    for (const ledge of this.ledges) this.sheds(ledge, around(near, ledge.x, ledge.z, Math.max(W.proud[1], ledge.long)), dry);
    for (const fire of this.fires) this.smokes(fire, near);
    return this.pack();
  }

  /**
   * The soot of one fire, up every wall it stands against or burns in an opening of, as far as
   * whatever is over it: a mantel throws the smoke out into the room.
   */
  private smokes(fire: Fire, near: ReadonlyMap<number, readonly Wall[]>): void {
    const { x, y, z } = fire;
    const walls = new Set(around(near, x, z, S.reach));
    const sooted: { wall: Wall; s: number; from: number }[] = [];
    for (const wall of walls) {
      const [nx, nz, off] = wall.face!;
      const out = x * nx + z * nz - off;
      const s = x * nz - z * nx;
      if (s < wall.s0 || s > wall.s1 || out > S.reach || out < -S.behind) continue;
      if (wall.r1 < y + 0.3 || wall.r0 > y + S.head) continue;
      // Behind the wall's face it is a hearth only if there is no wall in front of it: the
      // outside of a chimney is as near its fire as the inside is.
      const over = wall.cut.filter((c) => s > c.s0 && s < c.s1);
      if (out <= 0 && over.some((c) => y > c.r0 && y < c.r1)) continue;
      // It blackens from the head of its opening up, and in front of a wall from its own top.
      const from = out > 0 ? y : over.reduce((least, c) => (c.r0 >= y ? Math.min(least, c.r0) : least), Infinity);
      if (from <= y + S.head) sooted.push({ wall, s, from });
    }
    for (const { wall, s, from } of sooted) {
      const [nx, nz] = wall.face!;
      // The front of what it burns in, or the fire itself where that is nothing.
      let front = x * nx + z * nz;
      for (const { wall: other } of sooted) {
        const [ox, oz, off] = other.face!;
        if (ox * nx + oz * nz > 0.999) front = Math.max(front, off);
      }
      const stop = this.shelf(y, s, nx, nz, front) - from;
      const turn = Math.abs(fire.ux * nx + fire.uz * nz);
      const broad = Math.sqrt(1 - Math.min(1, turn * turn)) * fire.long + turn * fire.short;
      const half = Math.min(1.4, Math.max(0.25, broad));
      const down = Math.min(stop, S.rise[0] + S.rise[1] * half);
      if (down < 0.05 || from + down < wall.r0) continue;
      wall.runs.push({ x: s - wall.s0, y: from - wall.r0, down, hard: half, past: 2 });
    }
  }

  /**
   * How high the lowest thing is that stands over a fire at `(y, s)` and out past the `front` of
   * its hearth, to someone facing `(-nx, -nz)`. A lintel is flush with that and stops nothing.
   */
  private shelf(y: number, s: number, nx: number, nz: number, front: number): number {
    let least = Infinity;
    for (const ledge of this.ledges) {
      if (ledge.y >= least || ledge.y < y + 0.1) continue;
      const along = ledge.x * nz - ledge.z * nx;
      const out = ledge.x * nx + ledge.z * nz - front;
      if (Math.abs(along - s) > ledge.long || Math.abs(out) > ledge.long) continue;
      const turn = Math.abs(ledge.ux * nx + ledge.uz * nz);
      if (turn > 0.1 && turn < 0.995) continue;
      const [half, reach] = turn < 0.5 ? [ledge.long, ledge.short] : [ledge.short, ledge.long];
      if (Math.abs(along - s) < half && out - reach < 0.03 && out + reach > 0.06) least = ledge.y;
    }
    return least;
  }

  /** The runs off a ledge's two ends, down the outermost wall it stands on. */
  private sheds(ledge: Ledge, walls: readonly Wall[], dry: Dry): void {
    let on: Wall | null = null;
    let least = Infinity;
    let middle = 0;
    let half = 0;
    for (const wall of walls) {
      const [nx, nz, off] = wall.face!;
      if (ledge.y < wall.r0 + W.over || ledge.y > wall.r1 + 0.06) continue;
      const turn = Math.abs(ledge.ux * nx + ledge.uz * nz);
      if (turn > 0.1 && turn < 0.995) continue;
      const lengthwise = turn < 0.5;
      const reach = lengthwise ? ledge.short : ledge.long;
      const out = ledge.x * nx + ledge.z * nz - off;
      if (out - reach > 0.03 || out + reach < W.proud[0] || out + reach > W.proud[1] || out + reach >= least) continue;
      const along = lengthwise ? ledge.long : ledge.short;
      const s = ledge.x * nz - ledge.z * nx;
      if (along * 2 < W.long[0] || s < wall.s0 || s > wall.s1) continue;
      least = out + reach;
      on = wall;
      middle = s;
      half = along;
    }
    if (!on) return;
    const [nx, nz, off] = on.face!;
    for (const end of [-1, 1] as const) {
      const tip = middle + end * (half + 0.03);
      if (this.butted(nx * off + nz * tip, ledge.y, nz * off - nx * tip, nx, nz, off, least)) continue;
      const s = middle + end * (half - W.inset);
      if (s < on.s0 || s > on.s1) continue;
      const [a, b, c] = [Math.round(s * 20), Math.round(ledge.y * 20), Math.round(off * 20)];
      if (hash(a, b, c) > W.often) continue;
      const x = nx * off + nz * s;
      const z = nz * off - nx * s;
      if (dry(x, ledge.y, z, nx, nz)) continue;
      this.run(on, s, ledge.y, W.down, hash(b, c, a), 0.55 + 0.45 * hash(c, a, b), end);
    }
  }

  /** The runs from a wall's eave, one about every `leak.every` metres of a wall tall enough to have one. */
  private leaks(wall: Wall, dry: Dry): void {
    const [nx, nz, off] = wall.face!;
    const breadth = wall.s1 - wall.s0;
    if (wall.r1 - wall.r0 < W.leak.least || breadth < 1) return;
    const [a, b, c] = [Math.round(wall.s0 * 20), Math.round(wall.r1 * 20), Math.round(off * 20)];
    const n = Math.floor(breadth / W.leak.every + hash(a, b, c));
    for (let i = 0; i < n; i++) {
      const s = wall.s0 + (breadth * (i + 0.15 + 0.7 * hash(b + i, c, a))) / n;
      const y = wall.r1;
      if (dry(nx * off + nz * s, y - 0.3, nz * off - nx * s, nx, nz)) continue;
      this.run(wall, s, y, W.leak.down, hash(c + i, a, b), 0.9 + 0.4 * hash(a + i, b, c), 0);
    }
  }

  /** One run down `wall` from `(s, y)`, unless one is there already. */
  private run(wall: Wall, s: number, y: number, span: readonly [number, number], share: number, hard: number, past: Run["past"]): void {
    const x = s - wall.s0;
    const up = y - wall.r0;
    if (wall.runs.some((r) => Math.abs(r.x - x) < 0.25 && Math.abs(r.y - up) < 0.45)) return;
    const down = Math.min(up, span[0] + (span[1] - span[0]) * share);
    if (down > W.rise * 2) wall.runs.push({ x, y: up, down, hard, past });
  }

  /**
   * One array of four-word rows. Row 0's first word is where the cells begin, in words. Row
   * `n` is wall `n`: its left end on its paint, its foot, its breadth, and its cells. Then the
   * cells, a word each; then the runs, a row each.
   */
  private pack(): Uint32Array<ArrayBuffer> {
    const [cw, ch] = W.cell;
    const rows = this.walls.length + 1;
    const cells: number[][] = [];
    const runs: Run[] = [];
    const record = new Uint32Array(rows * 4);
    const real = new Float32Array(record.buffer);
    record[0] = rows * 4;
    this.walls.forEach((wall, i) => {
      const at = (i + 1) * 4;
      real[at] = wall.left;
      real[at + 1] = wall.r0;
      real[at + 2] = wall.s1 - wall.s0;
      if (wall.runs.length === 0) return;
      const across = Math.min(2 ** ACROSS_BITS - 1, Math.ceil((wall.s1 - wall.s0) / cw));
      const up = Math.min(2 ** UP_BITS - 1, Math.ceil((wall.r1 - wall.r0) / ch));
      record[at + 3] = cells.length * 2 ** (ACROSS_BITS + UP_BITS) + across * 2 ** UP_BITS + up;
      const mine: number[][] = Array.from({ length: across * up }, () => []);
      for (const run of wall.runs) {
        const soot = run.past === 2;
        const wide = soot ? run.hard * 1.8 : W.wide[0] + W.wide[1] * run.hard;
        const [low, high] = soot ? [run.y - run.hard, run.y + run.down] : [run.y - run.down, run.y + W.rise];
        const within = (v: number, most: number): number => Math.max(0, Math.min(most - 1, Math.floor(v)));
        for (let y = within(low / ch, up); y <= within(high / ch, up); y++) {
          for (let x = within((run.x - wide) / cw, across); x <= within((run.x + wide) / cw, across); x++) mine[y * across + x].push(runs.length);
        }
        runs.push(run);
      }
      cells.push(...mine);
    });
    // A cell names its runs by the first and how many, so each has its own copies, side by side.
    const cellRows = Math.ceil(cells.length / 4);
    const held = cells.reduce((n, c) => n + c.length, 0);
    const words = new Uint32Array((rows + cellRows + held) * 4);
    const floats = new Float32Array(words.buffer);
    words.set(record);
    let row = rows + cellRows;
    cells.forEach((cell, i) => {
      words[rows * 4 + i] = row * 2 ** COUNT_BITS + cell.length;
      for (const r of cell) {
        const run = runs[r];
        floats.set([run.x, run.y, run.down, run.hard + 2 * (run.past + 1)], row * 4);
        row++;
      }
    });
    return words;
  }

  /** What is in it, for a build's report. */
  get size(): { walls: number; ledges: number; runs: number; fires: number; sooted: number } {
    const runs = this.walls.flatMap((w) => w.runs);
    const sooted = runs.filter((r) => r.past === 2).length;
    return { walls: this.walls.length, ledges: this.ledges.length, runs: runs.length - sooted, fires: this.fires.length, sooted };
  }
}
