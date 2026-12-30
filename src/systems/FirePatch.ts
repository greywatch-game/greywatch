/**
 * FirePatch.ts — One molotov's fire as a PICTURE: burning ground laid over the
 * floor it is really on, and the flames standing on it, as one surface.
 * Owns: its arrays (`positions` about the fire's middle, `uvs`, `indices`), the
 * layout of its flames, and `lay`, which stands the lot on the floor under a
 * new fire. `GrenadeFx` holds one per fire slot; `render/FlameDraw.ts` uploads
 * it when `laid` moves and draws it by the fire's one program.
 * Invariants: the pool's edge is the BURN's — `CONFIG.molotov.fire.radius`,
 * brought in along any bearing a wall stands on, because petrol runs across a
 * floor and not through a wall, which is where the burn's line of sight stops
 * too. It is the line that tells a player where they may walk, so it is laid
 * on that radius and never scaled for looks. Everything is probed ONCE, at the
 * ignition, with the caller's ray buffer; its arrays are fixed in size and
 * nothing allocates after construction.
 * Never: decides whom a fire burns (`GrenadeSystem`); draws a random — a slot's
 * fire is the same layout every time and the shader seeds it off where it is.
 * Contract: `docs/grenades.md`, "The molotov".
 */
import { CONFIG } from "../config";
import { Vector3, type Vector3Like } from "../math";
import { FLAME, QUAD, SLENDER, sheetUv } from "../world/flame";
import type { RayHit, RayWorld } from "../world/RayWorld";
import type { TerrainField } from "../world/TerrainField";
import { floorUnder } from "./GrenadeSystem";

/** The pool's grid: bearings round it, and the rings along each as shares of its reach. */
const SPOKES = 24;
const RINGS = [0.25, 0.5, 0.75, 1] as const;
/** How far the pool lies over the floor it was probed on, metres: under a boot, over a floor's own relief. */
const LIFT = 0.045;
/** A step in the floor taller than this ends the pool: petrol runs down a stair, not off a roof. */
const LEDGE = 0.9;
/** How far short of a wall the pool and its flames stop, or a flame shows on the far side of it. */
const WALL_GAP = 0.25;

/** A flame of the patch: its bearing, its share of the reach, its size in metres, its seed. */
interface Stand {
  readonly spoke: number;
  readonly out: number;
  readonly h: number;
  readonly w: number;
  readonly seed: number;
  readonly ember: boolean;
}

const _middle = new Vector3();
const _dir = new Vector3();
const _probe = new Vector3();
const _lifted = new Vector3();
const _floor = new Vector3();

/** The flames: a tall few in the middle, a ring half their height, and a low broken edge. */
function stands(): Stand[] {
  const m = CONFIG.molotov.flames;
  const out: Stand[] = [];
  let n = 0;
  const seed = () => (++n * 0.381966) % 1;
  for (const band of [m.heart, m.body, m.rim]) {
    for (let i = 0; i < band.count; i++) {
      // Uneven by a fixed pattern: neither the spacing nor the height may read as a ring of candles.
      const j = seed();
      const spoke = ((i + 0.35 + 0.5 * j) / band.count) * SPOKES;
      const h = band.height * (0.78 + 0.44 * ((j * 3.7) % 1));
      out.push({
        spoke,
        out: band.from + (band.to - band.from) * ((j * 5.3) % 1),
        h,
        w: h * SLENDER * (0.8 + 0.2 * ((j * 7.9) % 1)),
        seed: j,
        ember: false,
      });
    }
  }
  for (let i = 0; i < m.embers; i++) {
    const j = seed();
    out.push({ spoke: j * SPOKES, out: 0.15 + 0.7 * ((j * 5.3) % 1), h: m.heart.height, w: 0.001, seed: j, ember: true });
  }
  return out;
}

export class FirePatch {
  readonly positions: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  /** Moves on every `lay`: what the draw uploads by. */
  laid = 0;

  private readonly stands = stands();
  /** Metres from the middle to the pool's edge on each spoke. */
  private readonly reach = new Float32Array(SPOKES);

  constructor() {
    const pool = 1 + SPOKES * RINGS.length;
    const vertices = pool + this.stands.length * 4;
    this.positions = new Float32Array(vertices * 3);
    this.uvs = new Float32Array(vertices * 2);
    const indices: number[] = [];
    const at = (ring: number, spoke: number) => 1 + ring * SPOKES + (spoke % SPOKES);
    for (let s = 0; s < SPOKES; s++) {
      indices.push(0, at(0, s), at(0, s + 1));
      for (let r = 1; r < RINGS.length; r++) {
        indices.push(at(r - 1, s), at(r, s), at(r, s + 1), at(r - 1, s), at(r, s + 1), at(r - 1, s + 1));
      }
    }
    this.stands.forEach((f, i) => {
      const v = pool + i * 4;
      for (let c = 0; c < 4; c++) {
        const [a, b] = sheetUv(f.ember ? FLAME.ember : FLAME.sheet, c, f.seed, f.h, f.w);
        this.uvs[(v + c) * 2] = a;
        this.uvs[(v + c) * 2 + 1] = b;
      }
      for (const c of QUAD) indices.push(v + c);
    });
    for (let v = 0; v < pool; v++) this.uvs[v * 2] = FLAME.pool;
    this.indices = Uint32Array.from(indices);
  }

  /** Stands the fire on the floor round `at`, its positions about that point. */
  lay(at: Vector3Like, rays: RayWorld | null, terrain: TerrainField, hit: RayHit): void {
    const R = CONFIG.molotov.fire.radius;
    const pos = this.positions;
    const floorAt = (x: number, z: number): number => {
      _probe.set(x, at.y + 1.2, z);
      return floorUnder(rays, terrain, hit, _lifted, _probe, 2.4, _floor).y;
    };
    const put = (v: number, x: number, y: number, z: number): void => {
      pos[v * 3] = x - at.x;
      pos[v * 3 + 1] = y - at.y;
      pos[v * 3 + 2] = z - at.z;
    };
    const middle = floorAt(at.x, at.z);
    put(0, at.x, middle + LIFT, at.z);
    _middle.set(at.x, at.y + CONFIG.molotov.fire.losLift, at.z);
    let sum = 0;
    for (let s = 0; s < SPOKES; s++) {
      const a = (s / SPOKES) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      _dir.set(cos, 0, sin);
      let reach: number = R;
      if (rays?.castRound(_middle, _dir, R, hit)) reach = Math.max(0.1, hit.distance - WALL_GAP);
      let last = middle;
      let held = 0;
      for (let r = 0; r < RINGS.length; r++) {
        let d = reach * RINGS[r];
        let y = floorAt(at.x + cos * d, at.z + sin * d);
        if (Math.abs(y - last) > LEDGE) {
          // The rest of the spoke is folded back onto the last floor it had.
          reach = Math.max(0.1, held);
        }
        if (d > reach) {
          d = reach;
          y = last;
        }
        put(1 + r * SPOKES + s, at.x + cos * d, y + LIFT, at.z + sin * d);
        last = y;
        held = d;
      }
      this.reach[s] = reach;
      for (let r = 0; r < RINGS.length; r++) this.uvs[(1 + r * SPOKES + s) * 2 + 1] = reach;
      sum += reach;
    }
    this.uvs[1] = sum / SPOKES;

    const pool = 1 + SPOKES * RINGS.length;
    for (let i = 0; i < this.stands.length; i++) {
      const f = this.stands[i];
      const s = Math.floor(f.spoke) % SPOKES;
      const a = (f.spoke / SPOKES) * Math.PI * 2;
      const d = Math.min(this.reach[s], this.reach[(s + 1) % SPOKES]) * f.out;
      const x = at.x + Math.cos(a) * d;
      const z = at.z + Math.sin(a) * d;
      const y = floorAt(x, z);
      for (let c = 0; c < 4; c++) put(pool + i * 4 + c, x, y, z);
    }
    this.laid++;
  }
}
