/**
 * FireSmoke.ts — The smoke that stands over a fire for as long as it burns: a
 * column over a molotov, a wisp over a burn barrel, in the explosions' own
 * billows.
 * Owns: one `BillowBatch` a fire (`batches`, which `Game` hands our renderer
 * beside the blasts': one draw, one paint), which fires smoke, and where every
 * billow is.
 * Invariants: a billow is a CLOSED FORM of its fire and the clock — no state is
 * kept per billow, so a barrel is smoking on the first frame of a round and a
 * slow frame draws the column a fast one does; every billow is born small and is
 * all wisps before it goes, so none appears or vanishes; **no billow's underside
 * comes below `CONFIG.graphics.fireSmoke.*.clear` over its fire's floor**, which
 * is over a standing head: smoke is drawn on a client and stops no round, so
 * smoke a body could stand behind would be cover to a person and none to a bot.
 * Under a roof a column stops short of it, and one with no room to rise is not
 * drawn, or it would come up through the floor above.
 * Never: decides anything; draws from an outcome's stream; allocates on a frame;
 * runs on the authority, which does not construct it.
 * Contract: `docs/grenades.md`, "The molotov".
 */
import { CONFIG } from "../config";
import { Vector3, type Vector3Like } from "../math";
import { newRayHit, type RayWorld } from "../world/RayWorld";
import { BillowBatch } from "./BlastFx";

type Spec = (typeof CONFIG.graphics.fireSmoke)["molotov" | "barrel"];

/** One smoking fire. */
interface Column {
  readonly batch: BillowBatch;
  readonly spec: Spec;
  on: boolean;
  /** The molotov it stands over, or -1: a barrel's, or one burnt out and still clearing. */
  id: number;
  x: number;
  y: number;
  z: number;
  /** When it was lit and when it stopped feeding its smoke, on this file's clock. */
  lit: number;
  out: number;
  /** How long a billow lasts here: less than the spec's under a roof. */
  life: number;
  seed: number;
}

/** Which icosphere the billows are instances of: the coarse one, for a thing this size. */
const SMALL = 1;
const _up = new Vector3(0, 1, 0);
const _from = new Vector3();

function column(spec: Spec): Column {
  const cap = Math.ceil(spec.life / spec.every) + 1;
  return { batch: new BillowBatch(SMALL, cap), spec, on: false, id: -1, x: 0, y: 0, z: 0, lit: 0, out: 0, life: 0, seed: 0 };
}

/** A number in [0, 1) for billow `i` of a column: the same whenever it is asked. */
function roll(i: number, seed: number, k: number): number {
  const v = Math.sin(i * 12.9898 + seed * 78.233 + k * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

export class FireSmoke {
  readonly batches: readonly BillowBatch[];
  private readonly molotovs: readonly Column[];
  private readonly barrels: readonly Column[];
  private seconds = 0;
  private rays: RayWorld | null = null;
  private readonly hit = newRayHit();
  private readonly windX: number;
  private readonly windZ: number;

  constructor() {
    const s = CONFIG.graphics.fireSmoke;
    // Two more than there can be fires, so a new one seldom cuts off a column still clearing.
    this.molotovs = Array.from({ length: CONFIG.molotov.fires + 2 }, () => column(s.molotov));
    this.barrels = Array.from({ length: s.barrels }, () => column(s.barrel));
    this.batches = [...this.molotovs, ...this.barrels].map((c) => c.batch);
    const [x, z] = CONFIG.wind.dir;
    const l = Math.hypot(x, z) || 1;
    this.windX = x / l;
    this.windZ = z / l;
  }

  /** A map's barrels, at their bases, and what stands over them. */
  setWorld(rays: RayWorld | null, barrels: readonly Vector3Like[]): void {
    this.reset();
    for (const c of this.barrels) {
      c.on = false;
      c.batch.hide();
    }
    this.rays = rays;
    if (import.meta.env.DEV && barrels.length > this.barrels.length) {
      throw new Error(`FireSmoke: this map has more than ${this.barrels.length} smoking barrels (CONFIG.graphics.fireSmoke.barrels)`);
    }
    for (let i = 0; i < Math.min(barrels.length, this.barrels.length); i++) {
      // Lit long before anybody came.
      this.light(this.barrels[i], -1, barrels[i], this.seconds - 1000 - i * 7.3);
    }
    // Posed now: the deploy screen looks at a world that has not stepped yet.
    this.update(0);
  }

  /** Molotov `id` has gone up on the floor at `at`. */
  ignite(id: number, at: Vector3Like): void {
    let c = this.molotovs[0];
    for (const m of this.molotovs) {
      if (!m.on) {
        c = m;
        break;
      }
      if (m.lit < c.lit) c = m;
    }
    this.light(c, id, at, this.seconds);
    // It stops feeding its smoke as it starts to die.
    c.out = this.seconds + CONFIG.molotov.fire.life - CONFIG.molotov.fire.fade;
  }

  /** Molotov `id` is out, however it went: nothing new rises, and what is up clears. */
  burntOut(id: number): void {
    for (const c of this.molotovs) {
      if (c.id !== id) continue;
      c.id = -1;
      c.out = Math.min(c.out, this.seconds);
    }
  }

  update(dt: number): void {
    this.seconds += dt;
    for (const c of this.molotovs) this.pose(c);
    for (const c of this.barrels) this.pose(c);
  }

  /** The molotovs' columns off the screen; a barrel burns on. */
  reset(): void {
    for (const c of this.molotovs) {
      c.on = false;
      c.id = -1;
      c.batch.hide();
    }
  }

  private light(c: Column, id: number, at: Vector3Like, when: number): void {
    const s = c.spec;
    c.on = true;
    c.id = id;
    c.x = at.x;
    c.y = at.y;
    c.z = at.z;
    c.lit = when;
    c.out = Number.POSITIVE_INFINITY;
    c.seed = Math.random();
    c.life = s.life;
    const top = s.clear + s.rise * s.life + 2 * s.to * s.long;
    _from.set(at.x, at.y + s.clear, at.z);
    if (this.rays?.castRound(_from, _up, top - s.clear, this.hit)) {
      c.life = Math.min(s.life, (this.hit.distance - 2 * s.to * s.long) / s.rise);
      if (c.life < 0.8) c.on = false;
    }
  }

  private pose(c: Column): void {
    const batch = c.batch;
    if (!c.on) {
      batch.hide();
      return;
    }
    const s = c.spec;
    const since = this.seconds - c.lit;
    batch.begin();
    const last = Math.floor(since / s.every);
    for (let i = Math.max(0, Math.ceil((since - c.life) / s.every)); i <= last; i++) {
      const born = i * s.every;
      if (c.lit + born > c.out) break;
      const a = since - born;
      const f = a / c.life;
      const gone = s.torn + (1 - s.torn) * Math.max(0, (f - s.fade) / (1 - s.fade));
      const big = 0.8 + 0.4 * roll(i, c.seed, 1);
      // It shrinks a little as it breaks: whole to the end, it dies as a cage of ink.
      const r = big * (s.to - (s.to - s.from) * Math.exp(-a / s.tau)) * (1 - 0.35 * gone);
      const yaw = roll(i, c.seed, 2) * Math.PI * 2;
      // Drawn in to the middle as it climbs, as a fire draws its own air, then let go down the wind.
      const out = s.spread * Math.sqrt(roll(i, c.seed, 3)) * (0.35 + 0.65 * Math.exp(-a * 1.4)) + 0.12 * a;
      const lean = s.lean * a * a;
      // One winding line for all of them: where the source was when each left it, opening as it climbs.
      const bend = s.curl * Math.min(a, 2.5);
      const turn = born * 1.7 - a * 0.9 + c.seed * 40;
      const wx = bend * Math.sin(turn);
      const wz = bend * Math.cos(turn * 0.83);
      // Laid along its way: up, and over with the wind.
      const over = (2 * s.lean * a) / s.rise;
      const l = Math.hypot(1, over);
      const ry = r * s.long;
      batch.push(
        c.x + Math.cos(yaw) * out + wx + this.windX * lean,
        // Its underside, lumps and all, is never under `clear`.
        c.y + s.clear + ry * (1 + CONFIG.graphics.blast.lump) + s.rise * a,
        c.z + Math.sin(yaw) * out + wz + this.windZ * lean,
        r, ry, (this.windX * over) / l, 1 / l, (this.windZ * over) / l,
        0, gone, roll(i, c.seed, 4), 0, s.warm * Math.max(0, 1 - a / s.warmFor),
      );
    }
    batch.end();
    if (batch.count === 0 && this.seconds > c.out) c.on = false;
  }
}
