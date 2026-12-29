/**
 * SoldierMotion.ts — What a soldier body is DOING, turned into a pose.
 * Owns: one body's gait phase, its smoothed velocity in its own feet's frame,
 * the kick of its last round, its magazine change and how far its rifle is up,
 * and the `SoldierPose` all of that fills. Poses nothing itself —
 * `animateSoldier` does, from what this hands it.
 * Invariants: `Bot` and `NetSoldier` both own one and drive it through the SAME
 * three calls (`step`, `fire`, `reload`), off the same observables — ground
 * actually covered, a round leaving, a magazine going in — so a bot and a
 * person moving, shooting and reloading alike are drawn alike, and nothing on
 * screen says which slots are AI. Everything here is a function of distance or
 * of time since an event, or smoothed by an exact exponential, so a body looks
 * the same at 30 fps and 144. **`fill` is stateful** (the ready, carry and
 * gait eases), so a bot fills EVERY frame whether or not its rig is drawn: its
 * muzzle is replayed off the pose (`Bot.muzzleWorld`), and a fill skipped
 * while the body was out of sight would leave that outcome to the camera.
 * Never: allocates per frame, or reads anything but what it is handed.
 */
import { BLADE, REST_POSE, type SoldierPose } from "./soldierPose";
import { PLAIN, type SoldierBuild } from "./soldierBuild";
import { backing, legsTurn, strideLength } from "./soldierGait";

/**
 * Rates, per second, for the exact-exponential smoothing below. Art constants
 * rather than `CONFIG`, like every other number a pose is made of: they say how
 * a body reads, not how the fight plays.
 */
const VELOCITY_RATE = 10;
const READY_UP_RATE = 9;
const READY_DOWN_RATE = 1.6;
const CARRY_RATE = 7;
/** How fast a body gets into a stride and out of one: a boot in the air when it stops comes down over a quarter of a second. */
const GAIT_RATE = 11;
/** How fast the legs come round to the way a body is going. */
const TURN_RATE = 8;
/** The furthest they go off the chest, radians, which is a rifle's blade off the look (`soldierPose.ts`): a back turns no further. */
const TWIST_MOST = 1.3;
/**
 * What a change of pace or direction does to a body, which is thrown the way it
 * is being PUSHED: forward into a start, back against a stop, into a turn. It is
 * how far the velocity of now is from the velocity of a moment ago, each eased,
 * at these two rates. Bodies here start and stop in a frame, so a lean read off
 * the acceleration itself would be a spike a frame long.
 */
const PUSH_FAST = 12;
const PUSH_SLOW = 4;
/** Radians of lean for each m/s of that, and the most of it there is. */
const LEAN = 0.16;
const LEAN_MOST = 0.24;
/** How fast a round's kick is taken back out of the body. */
const KICK_RATE = 13;
/**
 * How long after its last round a body keeps its rifle shouldered before it
 * comes down to low ready. Long enough that a burst-and-pause fight never
 * drops it, short enough that a patrol carries it low.
 */
const READY_HOLD = 3;
/** The speed band over which a run becomes a sprint carry — the player's sprint. */
const CARRY_FROM = 5.4;
const CARRY_TO = 6.3;

/** Frame-rate independent blend factor for a rate over `dt`. */
function ease(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export class SoldierMotion {
  /** The pose `fill` writes. One object per body, reused every frame. */
  readonly pose: SoldierPose = { ...REST_POSE };

  /** Seconds this body has been driven — the clock every event is stamped on. */
  private clock = 0;
  private phase = 0;
  /** Smoothed velocity in the FEET's frame, m/s: x right, z forward. */
  private vx = 0;
  private vz = 0;
  private heading = 0;
  /** The velocity over the ground eased fast and slow, world axes, m/s: `PUSH_FAST`. */
  private fastX = 0;
  private fastZ = 0;
  private slowX = 0;
  private slowZ = 0;
  /** The last burst: when its first round went, how many, how far apart. */
  private shotAt = -1e9;
  private shots = 0;
  private spacing = 0;
  private reloadAt = -1e9;
  private reloadFor = 1;
  private ready = 1;
  private carry = 0;
  private gait = 0;
  private back = false;

  /** `build` is how this body moves that another does not: `PLAIN` for a simulation's. */
  constructor(private readonly build: SoldierBuild = PLAIN) {
    this.pose.build = build;
    this.phase = build.phase;
  }

  /** Back to a body standing still with nothing in flight. Called on (re)spawn. */
  reset(): void {
    this.clock = 0;
    this.phase = this.build.phase;
    this.vx = 0;
    this.vz = 0;
    this.heading = 0;
    this.fastX = this.fastZ = this.slowX = this.slowZ = 0;
    this.pose.leanX = this.pose.leanZ = this.pose.turn = 0;
    this.back = false;
    this.shotAt = -1e9;
    this.shots = 0;
    this.reloadAt = -1e9;
    this.ready = 1;
    this.carry = 0;
    this.gait = 0;
  }

  /** Metres per second over the ground, smoothed. */
  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** True while a magazine change is being drawn. */
  get reloading(): boolean {
    const t = this.clock - this.reloadAt;
    return t >= 0 && t < this.reloadFor;
  }

  /**
   * Advances the body by one frame: `dt` seconds, over which it moved `dx, dz`
   * metres on the ground with its feet pointing along `feetYaw`. Returns true
   * when a boot went down, which both drivers turn into a footstep.
   *
   * The gait is advanced by DISTANCE rather than by time, so a footfall is a
   * point on the cycle and never a timer: a body slowed to a walk steps more
   * slowly for free, and one that is stopped (or grinding on a wall) stops
   * stepping. The left boot comes down at 0 and the right at pi.
   *
   * **The distance is `strideLength`'s**, which is also what the boots' paths
   * are scaled by: one length for both is what stands a boot still on the
   * ground, and what makes a bot and a person going at the same speed step at
   * the same rate.
   */
  step(dt: number, dx: number, dz: number, feetYaw: number): boolean {
    if (dt > 0) {
      this.clock += dt;
      // Into the feet's frame: z along where they point, x to their right.
      const s = Math.sin(feetYaw);
      const c = Math.cos(feetYaw);
      const k = ease(VELOCITY_RATE, dt);
      this.vx += ((dx * c - dz * s) / dt - this.vx) * k;
      this.vz += ((dx * s + dz * c) / dt - this.vz) * k;
      // Heading is held through a stop rather than snapping to forward, so a
      // body easing out of a strafe finishes it sideways.
      if (this.speed > 0.2) this.heading = Math.atan2(this.vx, this.vz);
      this.push(dt, dx / dt, dz / dt, s, c);
    }
    const dist = Math.hypot(dx, dz);
    if (dist <= 0) return false;
    const was = Math.floor(this.phase / Math.PI);
    // Strides by the ground covered the way the legs are going. A body that
    // reverses is braced against what it was doing until it has stopped doing
    // it, and its eased pace goes through nothing on the way: counted then, the
    // ground would spin its legs through strides a hand long.
    const c = Math.cos(feetYaw);
    const s = Math.sin(feetYaw);
    const along = (this.vx * (dx * c - dz * s) + this.vz * (dx * s + dz * c)) / Math.max(this.speed * dist, 1e-9);
    const strides = (dist * Math.max(0, Math.min(1, 2 * along)))
      / strideLength(this.speed, this.heading - this.pose.turn, this.pose.crouch, this.build.stride);
    this.phase += 2 * Math.PI * strides;
    return Math.floor(this.phase / Math.PI) !== was;
  }

  /** Leans the body into the push it is under, given its velocity and its feet's yaw as a sine and a cosine. */
  private push(dt: number, x: number, z: number, s: number, c: number): void {
    const fast = ease(PUSH_FAST, dt);
    const slow = ease(PUSH_SLOW, dt);
    this.fastX += (x - this.fastX) * fast;
    this.fastZ += (z - this.fastZ) * fast;
    this.slowX += (x - this.slowX) * slow;
    this.slowZ += (z - this.slowZ) * slow;
    const px = this.fastX - this.slowX;
    const pz = this.fastZ - this.slowZ;
    const much = Math.hypot(px, pz);
    const k = much > 1e-4 ? (LEAN_MOST * Math.tanh((LEAN * this.build.drive * much) / LEAN_MOST)) / much : 0;
    this.pose.leanX = (px * c - pz * s) * k;
    this.pose.leanZ = (px * s + pz * c) * k;
  }

  /**
   * A burst left the rifle: `rounds` of them, `spacing` seconds apart, the
   * first now. Offline that is one round at a time; a client is told a
   * snapshot interval's worth at once and lays them back out across it
   * exactly as it does their reports and tracers, so the kicks keep the rate.
   * A round fired cancels a magazine change, which is what it would take.
   */
  fire(rounds = 1, spacing = 0): void {
    this.shotAt = this.clock;
    this.shots = Math.max(1, rounds);
    this.spacing = Math.max(0, spacing);
    this.reloadAt = -1e9;
  }

  /** A magazine change starts now and takes `seconds`. */
  reload(seconds: number): void {
    this.reloadAt = this.clock;
    this.reloadFor = Math.max(0.3, seconds);
  }

  /**
   * Fills `pose` for this frame and returns it. `moving` is the driver's word
   * that the body is going somewhere, 0..1; how much of a gait that is is the
   * ground it covers, so a body grinding on a wall stands at it.
   *
   * `alert` raises the rifle to the shoulder before a round is fired and
   * keeps it out of a sprint carry, and only an offline bot passes it (it has
   * a target, or is searching for one). A client has nothing to read it
   * off, so over the wire a rifle comes up with the first round of a fight —
   * the same rule for a bot and a person, which is the invariant that matters.
   */
  fill(
    dt: number,
    moving: number,
    aim: number,
    twist: number,
    crouch: number,
    alert = false,
  ): SoldierPose {
    const p = this.pose;
    const speed = this.speed;

    // Kick: the most recent round of the burst that has actually gone.
    let kick = 0;
    if (this.shots > 0) {
      const since = this.clock - this.shotAt;
      const i =
        this.spacing > 0
          ? Math.min(this.shots - 1, Math.max(0, Math.floor(since / this.spacing)))
          : 0;
      const t = since - i * this.spacing;
      if (t >= 0) kick = Math.exp(-t * KICK_RATE);
    }
    const lastRound = this.shotAt + (this.shots - 1) * this.spacing;
    const r = this.reloading ? (this.clock - this.reloadAt) / this.reloadFor : 0;

    // Up at the first sign of a fight, down slowly once it has gone quiet.
    const want = alert || this.clock - lastRound < READY_HOLD || r > 0 ? 1 : 0;
    this.ready += (want - this.ready) * ease(want > this.ready ? READY_UP_RATE : READY_DOWN_RATE, dt);

    p.phase = this.phase;
    // Whole at anything a body does on purpose: a gait at half strength is legs
    // that cover half the ground, over ground going by at its own rate.
    const going = Math.min(1, moving * 4) * smooth(0.1, 0.6, speed);
    this.gait += (going - this.gait) * ease(GAIT_RATE, dt);
    p.moving = this.gait;
    p.speed = speed;
    p.heading = this.heading;
    this.back = backing(this.heading, this.back);
    const chest = twist + BLADE;
    const turn = legsTurn(speed, this.heading, this.back) * this.gait;
    p.turn += (Math.min(chest + TWIST_MOST, Math.max(chest - TWIST_MOST, turn)) - p.turn) * ease(TURN_RATE, dt);
    p.aim = aim;
    p.twist = twist;
    p.crouch = crouch;
    p.ready = this.ready;
    // Nobody sprints through a reload, with rounds going or with somebody to
    // shoot at, and a crouch is not a sprint however fast the numbers say it
    // is. Eased, so a rifle brought up out of a carry is brought up rather
    // than teleported.
    const carry = alert || r > 0 || kick > 0.05 ? 0 : smooth(CARRY_FROM, CARRY_TO, speed) * (1 - crouch);
    this.carry += (carry - this.carry) * ease(CARRY_RATE, dt);
    p.carry = this.carry;
    p.kick = kick;
    p.reload = r;
    return p;
  }
}
