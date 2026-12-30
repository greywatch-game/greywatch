/**
 * RotorWash.ts — What a helicopter does to the ground when it comes down: a
 * skirt of drawn BILLOWS rolling out from under each rotor, driven by how hard
 * that rotor is working the surface under it, and made of whatever that
 * surface is.
 * Owns: two rings per hull in the fleet that has a rotor, its dust and its
 * spray — every billow's motion, and the batch it is posed into (`BlastFx`'s
 * `BillowBatch`) — the two paints those are drawn with (`WashPaint`), the one
 * icosphere they are instances of, and the list of sites the WATER's own
 * shader draws its half from. Owns NO vehicle: it is handed the fleet once per
 * map install by `Game` and asks each hull one question a frame. Our renderer
 * draws every batch with the EXPLOSIONS' own program (`render/BlastDraw.ts`,
 * `Game.drawBlasts`), a draw for each paint.
 * Invariants: fixed capacity per ring, allocated on a map install and never
 * inside a round; a billow's place is a closed form of its age, so a slow frame
 * draws the skirt a fast one does; every billow is born small and is all wisps
 * before it goes, so none appears or vanishes; nothing here is a setting's to
 * thin, since a skirt of opaque dust hides whoever stands behind it.
 * Never: decides anything (no ray, no damage, no bearing); draws from an
 * outcome's stream; runs on the authority, which does not construct it.
 * Contract: `docs/vehicles.md`, "The dust under a rotor".
 */
import { CONFIG } from "../config";
import type { Vehicle } from "../entities/Vehicle";
import { createIcoSphere } from "../geometry/primitives";
import { Color3, Vector3 } from "../math";
import type { BlastField, BlastRecipe } from "../render/blastProgram";
import { blastValues, paintSmoke } from "../shaders/BlastShader";
import type { EnvironmentSpec } from "../world/environment";
import type { WaterRect } from "../world/MapBuilder";
import { waterY, type TerrainField } from "../world/TerrainField";
import { BillowBatch, type BillowShape } from "./BlastFx";

type Rgb = readonly [number, number, number];

/** One layer of a ring (`CONFIG.vehicles.wash`, which says what each number is). */
interface LayerSpec {
  readonly rate: number;
  readonly life: number;
  readonly inner: number;
  readonly outer: number;
  readonly reach: number;
  readonly drag: number;
  readonly from: number;
  readonly to: number;
  readonly tau: number;
  readonly wide: number;
  readonly long: number;
  readonly sit: number;
  readonly curl: number;
  readonly up: number;
  readonly fall: number;
  readonly fade: number;
  readonly sink: number;
  readonly roll: number;
}

/** What one kind of ring is made of: `CONFIG.vehicles.wash`'s `dust` or `spray`. */
interface RingSpec {
  readonly look: { readonly lump: number; readonly lumpScale: number; readonly rim: number; readonly erode: number };
  readonly bank: LayerSpec;
  readonly streak: LayerSpec;
}

/** One billow of a skirt. Plain numbers, so the pool is one shape. */
interface Puff {
  on: boolean;
  age: number;
  life: number;
  /** Where it was born, and the level bearing it leaves on. */
  x: number;
  z: number;
  ox: number;
  oz: number;
  /** The surface it was born on, and whether that was the land, which it then follows. */
  y: number;
  land: boolean;
  reach: number;
  size: number;
  /** Its share of its layer's lift: how hard the disc was working when it was thrown. */
  lift: number;
  spin: number;
  seed: number;
}

interface Layer {
  readonly spec: LayerSpec;
  readonly puffs: Puff[];
  /** Billows owed: the fraction the last frame's rate left over. */
  owed: number;
  /** How many it has thrown, which is what spaces their bearings. */
  thrown: number;
}

interface Ring {
  readonly batch: BillowBatch;
  readonly layers: readonly Layer[];
}

/** One rotor's two rings, and the hull they stand under. */
interface Wash {
  readonly dust: Ring;
  readonly spray: Ring;
  /** Null for a slot the current map has no machine for. */
  hull: Vehicle | null;
  /** `hull`'s index in the fleet `build` was handed, which its fade is read at. */
  slot: number;
  /**
   * The ring's radius, which the water's ripple is handed too: the rim of the
   * hole and the spray standing on it are one circle.
   */
  radius: number;
}

/** A water body flattened to what the surface test needs, resolved once a map. */
interface Pool {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  surface: number;
}

/** The golden angle: bearings that never bunch, however many are thrown. */
const GOLDEN = 2.399963;

/** What the top of any ground dries to — pulled toward, never reached. */
const PALE_DUST = Color3.FromHexString("#cfc4ae");

/**
 * What a ring is drawn with: an explosion's billow in this material's own four
 * tones, on a clock that stops when the fleet does.
 */
class WashPaint implements BlastRecipe {
  readonly values: Record<BlastField, Float32Array> = blastValues();

  constructor({ look }: RingSpec) {
    this.values.shape[1] = look.lump;
    this.values.shape[2] = look.lumpScale;
    this.values.rim[0] = look.rim;
    this.values.field[3] = look.erode;
  }

  setClock(seconds: number): void {
    this.values.time[0] = seconds;
  }

  setTones(deep: Rgb, shade: Rgb, body: Rgb, lit: Rgb): void {
    const v = this.values;
    v.smokeDeep.set(deep);
    // The fourth is what says the smoke is painted in tones of its own.
    v.smokeDeep[3] = 1;
    v.smokeShade.set(shade);
    v.smokeBody.set(body);
    v.smokeLit.set(lit);
  }
}

function newPuff(): Puff {
  return { on: false, age: 0, life: 1, x: 0, z: 0, ox: 1, oz: 0, y: 0, land: false, reach: 0, size: 0, lift: 0, spin: 0, seed: 0 };
}

function newRing(spec: RingSpec): Ring {
  const layer = (l: LayerSpec): Layer => ({ spec: l, puffs: Array.from({ length: most(l) }, newPuff), owed: 0, thrown: 0 });
  return { batch: new BillowBatch(0, mostOf(spec)), layers: [layer(spec.bank), layer(spec.streak)] };
}

/** The longest a billow lives, as a share of its ring's `life`. */
const LONGEST = 1.15;

/** Every life a layer can have running at the hardest rate it is ever asked for. */
function most(l: LayerSpec): number {
  return Math.ceil(l.rate * l.life * LONGEST) + 1;
}

function mostOf(spec: RingSpec): number {
  return most(spec.bank) + most(spec.streak);
}

export class RotorWash {
  /** The one icosphere every billow is an instance of. */
  readonly shape: BillowShape;
  readonly dustPaint = new WashPaint(CONFIG.vehicles.wash.dust);
  readonly sprayPaint = new WashPaint(CONFIG.vehicles.wash.spray);
  /** Every rotor's batch of each, for `Game`'s pull. They grow with the fleet. */
  readonly dust: BillowBatch[] = [];
  readonly spray: BillowBatch[] = [];
  readonly dustCapacity = CONFIG.vehicles.wash.rotors * mostOf(CONFIG.vehicles.wash.dust);
  readonly sprayCapacity = CONFIG.vehicles.wash.rotors * mostOf(CONFIG.vehicles.wash.spray);

  private readonly washes: Wash[] = [];
  private readonly pools: Pool[] = [];
  private terrain: TerrainField | null = null;
  /** Seconds the fleet has moved for, which is all the time these billows know. */
  private seconds = 0;

  /** Where `washTo` puts the surface under a hull. One scratch, reused. */
  private readonly at = new Vector3();

  /**
   * The rotors currently working water, packed as `wgsl/water.ts` wants them —
   * x, z, radius, strength — valid up to `siteCount`; the tail is stale and the
   * shader never looks at it.
   */
  private readonly washSites = new Float32Array(CONFIG.water.wash.sites * 4);
  private washCount = 0;

  constructor() {
    const data = createIcoSphere({ radius: 1, subdivisions: CONFIG.vehicles.wash.facets, flat: false });
    this.shape = { positions: data.positions, indices: data.indices };
  }

  get sites(): Float32Array {
    return this.washSites;
  }

  /** How many of `sites` this frame filled. */
  get siteCount(): number {
    return this.washCount;
  }

  /**
   * Points the rings at a freshly built fleet and mixes this map's paints. The
   * pool GROWS and never shrinks: a ring is the same on every kind and map, so
   * an install changes only which hull each one follows.
   */
  build(hulls: readonly Vehicle[], water: readonly WaterRect[], terrain: TerrainField, env: EnvironmentSpec): void {
    this.clear();
    this.terrain = terrain;
    this.paint(env);
    for (const r of water) {
      this.pools.push({
        minX: r.x - r.width / 2,
        maxX: r.x + r.width / 2,
        minZ: r.z - r.depth / 2,
        maxZ: r.z + r.depth / 2,
        surface: waterY(r, terrain),
      });
    }
    const w = CONFIG.vehicles.wash;
    let i = 0;
    for (let slot = 0; slot < hulls.length; slot++) {
      const hull = hulls[slot];
      if (!hull.flies) continue;
      if (i === w.rotors) {
        if (import.meta.env.DEV) throw new Error(`RotorWash: this map flies more than ${w.rotors} hulls (CONFIG.vehicles.wash.rotors)`);
        break;
      }
      if (i === this.washes.length) {
        const wash: Wash = { dust: newRing(w.dust), spray: newRing(w.spray), hull: null, slot: 0, radius: 0 };
        this.washes.push(wash);
        this.dust.push(wash.dust.batch);
        this.spray.push(wash.spray.batch);
      }
      const wash = this.washes[i++];
      wash.hull = hull;
      wash.slot = slot;
      wash.radius = hull.spec.drive.collideRadius * w.spread;
    }
  }

  /**
   * One frame: every ring told how hard its machine is working the surface
   * under it, every billow moved, and the water told where the holes are.
   *
   * `stepped` is `Game.fleetStepped`. A held world is a machine hanging
   * motionless, so nothing moves here either: the skirt holds as an
   * explosion's smoke does, and the sites are empty.
   *
   * `fades` is each hull's draw-distance fade by its index in the fleet
   * (`Game.hullFades`): the share of the ring's RATE and of the ripple's
   * strength that is spent, so a hull faded out takes its wash with it, and
   * exactly 1 on a map that states no distance.
   */
  update(dt: number, stepped: boolean, fades: ArrayLike<number>): void {
    this.washCount = 0;
    if (!stepped) return;
    this.seconds += dt;
    this.dustPaint.setClock(this.seconds);
    this.sprayPaint.setClock(this.seconds);
    for (const wash of this.washes) {
      this.age(wash.dust, dt);
      this.age(wash.spray, dt);
      this.blow(wash, dt, fades[wash.slot] ?? 1);
      this.pose(wash.dust);
      this.pose(wash.spray);
    }
  }

  /** This frame's billows off one rotor, of whichever material is under it. */
  private blow(wash: Wash, dt: number, fade: number): void {
    const hull = wash.hull;
    if (!hull || fade <= 0) return;
    const dry = hull.washTo(this.at);
    if (dry <= 0) return;
    const surface = this.surfaceOver();
    if (Number.isNaN(surface)) {
      const land = this.onLand();
      for (const l of wash.dust.layers) this.throwFrom(l, wash.radius, dry, fade, dt, land);
      return;
    }
    // Asked a SECOND time with the water's own height as the floor: the skyline
    // under a machine over a bay is the BED, metres below what it is working.
    const wet = hull.washTo(this.at, surface);
    if (wet <= 0) return;
    for (const l of wash.spray.layers) this.throwFrom(l, wash.radius, wet, fade, dt, false);
    if (this.washCount === CONFIG.water.wash.sites) return;
    const o = this.washCount++ * 4;
    this.washSites[o] = this.at.x;
    this.washSites[o + 1] = this.at.z;
    this.washSites[o + 2] = wash.radius;
    this.washSites[o + 3] = wet * fade;
  }

  /**
   * One layer's births this frame, each as old as the instant in the frame it was
   * due. How hard the disc is working is spent on how MANY, how far and how big,
   * by its root — a machine at five metres owes a ring still, and a third of the
   * billows is a scatter of stones; the fade on how many alone, so a fading skirt
   * is the same one thinner.
   */
  private throwFrom(layer: Layer, radius: number, strength: number, fade: number, dt: number, land: boolean): void {
    const s = layer.spec;
    const hard = Math.sqrt(strength);
    const rate = s.rate * hard * fade;
    layer.owed += rate * dt;
    while (layer.owed >= 1) {
      layer.owed -= 1;
      const p = layer.puffs.find(idle);
      if (!p) continue;
      const yaw = layer.thrown++ * GOLDEN + (Math.random() - 0.5) * 0.5;
      p.on = true;
      p.age = Math.min(dt, layer.owed / rate);
      p.life = s.life * (0.75 + (LONGEST - 0.75) * Math.random());
      p.ox = Math.cos(yaw);
      p.oz = Math.sin(yaw);
      const out = radius * (s.inner + (s.outer - s.inner) * Math.random());
      p.x = this.at.x + p.ox * out;
      p.z = this.at.z + p.oz * out;
      p.y = this.at.y;
      p.land = land;
      p.reach = s.reach * (0.4 + 0.6 * hard) * (0.7 + 0.5 * Math.random());
      p.size = (0.55 + 0.45 * hard) * (0.6 + 0.65 * Math.random());
      p.lift = hard * (0.4 + 0.9 * Math.random());
      p.spin = Math.random() * Math.PI * 2;
      p.seed = Math.random();
    }
  }

  private age(ring: Ring, dt: number): void {
    for (const l of ring.layers) {
      for (const p of l.puffs) {
        if (!p.on) continue;
        p.age += dt;
        if (p.age >= p.life) p.on = false;
      }
    }
  }

  /**
   * Every billow where its age puts it: run out along the ground under drag,
   * lifted late where the outflow curls up and back over itself, and settling
   * as it breaks. A bank's ROLLS that way too, its top coming back toward the
   * machine; a streak is laid along its flight.
   */
  private pose(ring: Ring): void {
    ring.batch.begin();
    for (const { spec: s, puffs } of ring.layers) {
      for (const p of puffs) {
        if (!p.on) continue;
        const k = p.age / p.life;
        const slow = Math.exp(-s.drag * p.age);
        const x = p.x + p.ox * p.reach * (1 - slow);
        const z = p.z + p.oz * p.reach * (1 - slow);
        const gone = k < s.fade ? 0 : (k - s.fade) / (1 - s.fade);
        // It shrinks as it breaks: whole to the end, it dies as a cage of ink.
        const r = p.size * (s.to - (s.to - s.from) * Math.exp(-p.age / s.tau)) * (1 - 0.5 * gone);
        const y =
          (p.land ? this.floorAt(x, z) : p.y) +
          r * (s.sit - s.sink * gone) +
          p.lift * (s.curl * k * k * (3 - 2 * k) + s.up * p.age) -
          s.fall * p.age * p.age;
        if (s.long === 0) {
          ring.batch.pushRolled(x, y, z, r, s.wide, p.ox, p.oz, p.spin + p.age * s.roll, gone, p.seed);
          continue;
        }
        const out = p.reach * s.drag * slow;
        const up = p.lift * s.up - 2 * s.fall * p.age;
        const fast = Math.hypot(out, up) || 1;
        ring.batch.push(x, y, z, r, r * s.long, (p.ox * out) / fast, up / fast, (p.oz * out) / fast, 0, gone, p.seed, 0, 0);
      }
    }
    ring.batch.end();
  }

  /** Whether the surface `washTo` found is the land itself, and not a roof or a quay on it. */
  private onLand(): boolean {
    return Math.abs(this.at.y - (this.terrain?.heightAt(this.at.x, this.at.z) ?? 0)) < 0.3;
  }

  /** The land at a point, or the water over it: what a billow running outward stays on. */
  private floorAt(x: number, z: number): number {
    let y = this.terrain?.heightAt(x, z) ?? 0;
    for (const p of this.pools) {
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && p.surface > y) y = p.surface;
    }
    return y;
  }

  /**
   * The height of the water over the point `washTo` just found, or NaN when that
   * point is dry. The HEIGHT half is what makes it a test rather than a
   * footprint: a jetty or a beached hull inside a rect stands above the surface.
   */
  private surfaceOver(): number {
    for (const p of this.pools) {
      if (this.at.x < p.minX || this.at.x > p.maxX) continue;
      if (this.at.z < p.minZ || this.at.z > p.maxZ) continue;
      if (this.at.y < p.surface) return p.surface;
    }
    return NaN;
  }

  /**
   * This map's two paints, as the four near tones its smoke is drawn in.
   *
   * Dust is the map's FLOOR under the map's light, pulled toward the pale fines
   * a wind lifts first, stepped as the map's smoke is and mixed with it: so it
   * is the ground's, and an explosion going off beside it is the same drawing. Spray is the water it
   * came off — the whitewater the surface's own crests are drawn in, over the
   * shoal — lit the same way, `foamColor` being near-white on every map and a
   * night's spray not.
   */
  private paint(env: EnvironmentSpec): void {
    const w = CONFIG.vehicles.wash;
    paintSmoke(this.dustPaint.values, env.smoke);
    paintSmoke(this.sprayPaint.values, env.smoke);
    const light = surfaceLight(env);
    const dust = Color3.Lerp(Color3.FromHexString(env.floorColor), PALE_DUST, w.pale).multiply(light);
    const smoke = env.smoke;
    const top = smoke ? brightness(smoke.lit) : 1;
    const tone = (hex: string | undefined, none: number): Rgb => {
      const k = w.lift * (hex === undefined ? none : brightness(hex) / top) ** w.depth;
      const c = hex === undefined ? null : Color3.FromHexString(hex);
      const mix = (own: number, its: number | undefined): number => Math.min(1, its === undefined ? own * k : its + (own * k - its) * w.own);
      return [mix(dust.r, c?.r), mix(dust.g, c?.g), mix(dust.b, c?.b)];
    };
    this.dustPaint.setTones(tone(smoke?.deep, 0.35), tone(smoke?.shade, 0.5), tone(smoke?.body, 0.72), tone(smoke?.lit, 1));
    // A map that paints no smoke states nothing to give a high billow up to.
    if (!smoke) this.dustPaint.values.smokeAway.set(this.dustPaint.values.smokeBody);
    if (!env.water) return;
    const white = (hex: string): Color3 => {
      const c = Color3.FromHexString(hex).multiply(light);
      const grey = (c.r + c.g + c.b) / 3;
      return Color3.Lerp(c, new Color3(grey, grey, grey), w.whiten);
    };
    const foam = white(env.water.foamColor);
    const body = white(env.water.shallowColor);
    const key = Color3.FromHexString(env.lighting.color).scale(env.lighting.intensity * w.glint);
    const mix = (k: number): Rgb => [body.r + (foam.r - body.r) * k, body.g + (foam.g - body.g) * k, body.b + (foam.b - body.b) * k];
    this.sprayPaint.setTones(mix(0.25), mix(0.5), mix(0.8), [
      Math.min(1, foam.r * (1 + key.r)),
      Math.min(1, foam.g * (1 + key.g)),
      Math.min(1, foam.b * (1 + key.b)),
    ]);
  }

  /** Lets go of every hull, pool and billow, keeping the rings. */
  clear(): void {
    this.pools.length = 0;
    this.terrain = null;
    for (const wash of this.washes) {
      wash.hull = null;
      this.empty(wash.dust);
      this.empty(wash.spray);
    }
    this.washCount = 0;
  }

  private empty(ring: Ring): void {
    for (const l of ring.layers) {
      for (const p of l.puffs) p.on = false;
      l.owed = 0;
    }
    ring.batch.hide();
  }
}

function idle(p: Puff): boolean {
  return !p.on;
}

function brightness(hex: string): number {
  const c = Color3.FromHexString(hex);
  return (c.r + c.g + c.b) / 3;
}

/**
 * What the map's light does to a HORIZONTAL surface, as one multiplier: the
 * ambient and the sky fill whole and the key by how far above the horizon it
 * is (`direction` is where the light TRAVELS). Clamped, since a bright map's
 * sum passes 1.
 */
function surfaceLight(env: EnvironmentSpec): Color3 {
  const l = env.lighting;
  const lit = Color3.FromHexString(l.ambientColor).scale(l.ambientIntensity);
  lit.addInPlace(Color3.FromHexString(l.skyLightColor).scale(l.skyLightIntensity));
  lit.addInPlace(Color3.FromHexString(l.color).scale(l.intensity * Math.max(0, -l.direction[1])));
  lit.r = Math.min(1, lit.r);
  lit.g = Math.min(1, lit.g);
  lit.b = Math.min(1, lit.b);
  return lit;
}
