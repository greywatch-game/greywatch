/**
 * Plume.ts — The column of ash over a crater (`SkySpec.eruption`): real billows standing
 * at a real place on the map, drawn by the EXPLOSIONS' own program (`wgsl/blast.ts`,
 * `PLUME`), so a shell going off in front of it and the mountain behind are one drawing.
 * Owns: `Plume` — where every billow is at a moment (`pose`), and the values it is drawn
 * with (`BlastRecipe`), its smoke in the map's own colours (`EnvironmentSpec.smoke`).
 * Invariants: a billow's place is a pure function of the sky's clock, taken in doubles, so
 * it climbs every frame, never steps, and every client of a match sees the same column;
 * one is born small inside the crater and is all wisps before it is born again, so none
 * appears or goes; it allocates nothing on a frame.
 * Never: decides anything (no ray, no bot and no server has heard of it); draws from
 * `Math.random`; imports the renderer's values (`Game` owns the draw).
 */
import { CONFIG } from "../config";
import { createIcoSphere } from "../geometry/primitives";
import { Color3 } from "../math";
import type { BlastDraw } from "../render/BlastDraw";
import type { BlastField, BlastRecipe } from "../render/blastProgram";
import { blastValues, paintSmoke } from "../shaders/BlastShader";
import type { EruptionSpec, SmokeSpec } from "../world/environment";

const TURN = Math.PI * 2;
/** A number in 0..1 for a billow and a question about it. */
function draw(id: number, ask: number): number {
  const x = Math.sin((id % 8191) * 127.1 + ask * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function ease(from: number, to: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export class Plume implements BlastRecipe {
  readonly values: Record<BlastField, Float32Array> = blastValues();
  /** The one shape every billow is an instance of. */
  readonly shape: { positions: ArrayLike<number>; indices: ArrayLike<number> };
  readonly count: number;
  /** A sphere round all of it, for the frustum. */
  readonly bounds = { x: 0, y: 0, z: 0, radius: 0 };
  /** How many of the billows `pose` wrote last have any fire on them: the first ones, and all the bloom need be asked of. */
  burning = 0;
  private vent: EruptionSpec["vent"] | null = null;
  private seconds = 0;
  private readonly order: Int32Array;
  private readonly keys: Float64Array;

  constructor(lite: boolean) {
    const cfg = CONFIG.sky.eruption.column;
    this.count = lite ? cfg.billowsLite : cfg.billows;
    const data = createIcoSphere({ radius: 1, subdivisions: lite ? cfg.facetsLite : cfg.facets, flat: false });
    this.shape = { positions: data.positions, indices: data.indices };
    this.order = new Int32Array(this.count);
    this.keys = new Float64Array(this.count);
    // The clock a drawn frame reads is a slowed one (`blow`), and cut so fine it never steps.
    const fine = 4000;
    this.values.shape.set([fine, cfg.lump, cfg.lumpScale, CONFIG.graphics.blast.drift * (CONFIG.graphics.blast.fps / fine)]);
    this.values.field[2] = cfg.ragged;
    // Whole to its edge until it goes: bitten there as an explosion is, it would lose specks all at once as it began to.
    this.values.rim[0] = 0;
  }

  get standing(): boolean {
    return this.vent !== null;
  }

  stand(spec: EruptionSpec, smoke: SmokeSpec | undefined): void {
    const cfg = CONFIG.sky.eruption.column;
    this.vent = spec.vent;
    const [x, y, z] = spec.vent.at;
    paintSmoke(this.values, smoke);
    Color3.FromHexString(spec.ash).toArray(this.values.smokeAway);
    this.values.plumeAt.set([x, y, z, cfg.top]);
    const [lx, ly, lz] = cfg.light;
    const level = Math.hypot(lx, ly, lz);
    this.values.plumeLight.set([lx / level, ly / level, lz / level, 0]);
    const [wx, wz] = CONFIG.wind.dir;
    const lean = (cfg.lean * cfg.top + cfg.head) * 0.5;
    this.bounds.x = x + wx * lean;
    this.bounds.y = y + cfg.top * 0.5;
    this.bounds.z = z + wz * lean;
    this.bounds.radius = Math.hypot(cfg.top * 0.5, lean) + cfg.wide * 2;
  }

  clear(): void {
    this.vent = null;
  }

  /** The sky's clock, which is what the ash climbs by. */
  blow(seconds: number): void {
    this.seconds = seconds;
    // A match's clock is large: taken round in doubles, before a shader's floats would step.
    this.values.time[0] = (seconds * CONFIG.sky.eruption.column.slow) % 4096;
  }

  /** Every billow `seen` says is in sight as it stands now, those with fire on them ahead of
   * the rest and each lot nearest the eye first, into the draw's arrays: how many, and in `burning` how many of those burn. */
  pose(into: BlastDraw, eye: { x: number; y: number; z: number }, seen: (x: number, y: number, z: number, radius: number) => boolean): number {
    const vent = this.vent;
    if (!vent) return 0;
    const cfg = CONFIG.sky.eruption.column;
    const [wx, wz] = CONFIG.wind.dir;
    const n = this.count;
    const turns = this.seconds / cfg.climb;
    let kept = 0;
    this.burning = 0;
    for (let i = 0; i < n; i++) {
      // How far up its life, and which billow of all there have been it is.
      const at = i / n + turns;
      const born = Math.floor(at);
      const k = at - born;
      const id = i + (born % 4096) * n;
      const y = cfg.top * (1 - (1 - k) ** cfg.rush);
      const wide = vent.radius + (cfg.wide - vent.radius) * k ** cfg.swell;
      const head = ease(cfg.headFrom, 1, k);
      const round = (i * 0.38196601 + draw(id, 1) * 0.2) * TURN;
      const out = wide * (0.35 + 0.45 * draw(id, 2)) * (1 + head * cfg.spread);
      const down = y * cfg.lean + head * head * cfg.head;
      const px = vent.at[0] + wx * down + Math.cos(round) * out;
      const py = vent.at[1] - vent.radius * 0.6 + y + (draw(id, 3) - 0.5) * wide * 0.3;
      const pz = vent.at[2] + wz * down + Math.sin(round) * out;
      const r = wide * (0.5 + 0.55 * draw(id, 4) ** 1.5) * (1 + 0.45 * head) * ease(-0.02, 0.05, k);
      const tall = r * (1 - 0.25 * head);
      if (!seen(px, py, pz, r * (1 + cfg.lump * 1.2))) continue;

      const heat = cfg.heat * (1 - ease(0, cfg.hot, k));
      const warmth = cfg.warm * Math.exp(-k / cfg.warmTo);
      // Under this no pixel of it is in either of the shader's bands of firelight.
      const cold = heat <= 0 && warmth < 0.31;
      if (!cold) this.burning++;
      const key = (px - eye.x) ** 2 + (py - eye.y) ** 2 + (pz - eye.z) ** 2 + (cold ? 1e9 : 0);
      let slot = kept++;
      while (slot > 0 && this.keys[slot - 1] > key) {
        this.keys[slot] = this.keys[slot - 1];
        this.order[slot] = this.order[slot - 1];
        slot--;
      }
      this.keys[slot] = key;
      this.order[slot] = i;

      // It rolls outward as it climbs, about the level line across its way out.
      const roll = draw(id, 5) * TURN - k * cfg.roll;
      const c = Math.cos(roll);
      const s = Math.sin(roll);
      const ox = Math.cos(round);
      const oz = Math.sin(round);
      const o = i * 16;
      const m = this.posed;
      m[o] = ox * c * r;
      m[o + 1] = s * tall;
      m[o + 2] = oz * c * r;
      m[o + 4] = -ox * s * r;
      m[o + 5] = c * tall;
      m[o + 6] = -oz * s * r;
      m[o + 8] = -oz * r;
      m[o + 9] = 0;
      m[o + 10] = ox * r;
      m[o + 12] = px;
      m[o + 13] = py;
      m[o + 14] = pz;
      m[o + 15] = 1;
      const b = this.billows;
      b[i * 4] = heat;
      b[i * 4 + 1] = ease(cfg.wispsFrom, 1, k);
      b[i * 4 + 2] = draw(id, 6);
      // Which side of the column it is on, so the whole of it has a lit side and not only each of its billows.
      b[i * 4 + 3] = Math.cos(round) * this.values.plumeLight[0] + Math.sin(round) * this.values.plumeLight[2];
      this.warmth[i] = warmth;
    }
    for (let j = 0; j < kept; j++) {
      const i = this.order[j];
      for (let e = 0; e < 16; e++) into.matrices[j * 16 + e] = this.posed[i * 16 + e];
      for (let e = 0; e < 4; e++) into.billows[j * 4 + e] = this.billows[i * 4 + e];
      into.warmth[j] = this.warmth[i];
    }
    return kept;
  }

  private readonly posed = new Float32Array(CONFIG.sky.eruption.column.billows * 16);
  private readonly billows = new Float32Array(CONFIG.sky.eruption.column.billows * 4);
  private readonly warmth = new Float32Array(CONFIG.sky.eruption.column.billows);
}
