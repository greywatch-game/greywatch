/**
 * Momentum.ts — What a body on foot is doing over the ground, as a VELOCITY:
 * how it gathers pace, how it sheds it, and what a wall or a jump does to it.
 * Owns: the player's horizontal velocity and the ground still owed to a sweep.
 * Every rate is `CONFIG.player.momentum`'s. It moves nothing itself — `Player`
 * takes `stepX`/`stepZ` to the sweep and hands back what the sweep found.
 * Invariants:
 * - **Stepped EXACTLY at any `dt`** along a straight line: every change of pace
 *   is a constant rate, integrated in closed form up to the corner where the
 *   rate changes. A stop that took longer at 60 Hz than at 240 would be a
 *   different game on each display, and where a body stands is where its rounds
 *   start from.
 * - **The pace and the DIRECTION are two moves.** Along the way asked for, a
 *   body gathers and brakes; across it, what it was doing is shed at `brake`.
 *   One rate over the pair would turn a sprint as slowly as it builds one,
 *   which is skating.
 * - **A step the sweep would not make is carried, never dropped**: one under
 *   its millimetre (`COLLISIONS_EPSILON`), and a slide along a wall under its
 *   four and a half. From rest a frame at 144 Hz asks for half a millimetre,
 *   and dropped it is a body that can never pull away, or that sticks to a wall
 *   on a fast display and not on a slow one.
 * - **Which way a wall is comes from the sweep's CONTACTS**, never from what is
 *   missing out of the step: with a slide dropped that points the way the body
 *   was going, and a jog that brushed a wall would be stopped by it.
 * - **What a wall takes is taken down to `lean` and not to nothing.** The
 *   sweep hands back a little less than it was asked for on every frame of a
 *   steep ramp or a kerb too, and a velocity cut to that share each frame
 *   compounds: the climb would be a crawl, and a slower one the faster the
 *   display.
 * - **A body does not ask for what the wall it is on would not give.** Asked
 *   for a way INTO a wall, it takes the pace along it for sideways motion to be
 *   shed, and running down a wall at an angle comes out at half its pace.
 * Never: reads an input, a camera or the world.
 */
import { CONFIG } from "../config";
import type { SweepFound } from "../world/CollisionField";
import { COLLISIONS_EPSILON } from "../world/CollisionField";
import { MAX_CONTACTS } from "../world/ellipsoidSweep";

/**
 * The longest slide along a wall the sweep drops rather than makes, m: its own
 * `closeDistance`, in this body's ellipsoid. See `met`.
 */
const SLIDE_DROPPED = COLLISIONS_EPSILON * 10 * CONFIG.player.radius;

/** What `gather` worked out: the pace at the end of the frame, and the ground made. */
let paceAfter = 0;
let ground = 0;

/**
 * Takes `v` (m/s along the way asked for, negative when the body is still
 * going the other way) toward `want` for `dt` seconds.
 */
function gather(v: number, want: number, dt: number): void {
  const m = CONFIG.player.momentum;
  const jog = CONFIG.player.moveSpeed;
  let left = dt;
  ground = 0;
  while (left > 0 && v !== want) {
    let rate: number;
    let to: number;
    if (v > want) {
      rate = -m.brake;
      to = want;
    } else if (v < 0) {
      rate = m.brake;
      to = 0;
    } else if (v < jog) {
      rate = m.accel;
      to = Math.min(want, jog);
    } else {
      rate = m.sprintAccel;
      to = want;
    }
    const need = (to - v) / rate;
    const t = Math.min(left, need);
    const next = need <= left ? to : v + rate * t;
    ground += ((v + next) / 2) * t;
    v = next;
    left -= t;
  }
  ground += v * left;
  paceAfter = v;
}

export class Momentum {
  /** m/s, on the world's axes. */
  x = 0;
  z = 0;
  /** The ground this frame asks the sweep for, m, with whatever was still owed. */
  stepX = 0;
  stepZ = 0;
  /** The walls the last sweep met: the way into each, and the pace it left that way, m/s. */
  private walls = 0;
  private readonly wallX = new Float64Array(MAX_CONTACTS);
  private readonly wallZ = new Float64Array(MAX_CONTACTS);
  private readonly wallPace = new Float64Array(MAX_CONTACTS);

  get speed(): number {
    return Math.hypot(this.x, this.z);
  }

  /** Whether `stepX`/`stepZ` is a step the sweep would write at all. */
  get due(): boolean {
    return Math.hypot(this.stepX, this.stepZ) > COLLISIONS_EPSILON;
  }

  /** Standing still: a body that has been PUT somewhere rather than walked there. */
  stop(): void {
    this.x = 0;
    this.z = 0;
    this.stepX = 0;
    this.stepZ = 0;
    this.walls = 0;
  }

  /**
   * A frame with feet on the ground, wanting the velocity `wishX, wishZ` —
   * zero for a body that has been asked for nothing, which brakes.
   */
  walk(dt: number, wishX: number, wishZ: number): void {
    for (let i = 0; i < this.walls; i++) {
      const over = wishX * this.wallX[i] + wishZ * this.wallZ[i] - this.wallPace[i];
      if (over <= 0) continue;
      wishX -= this.wallX[i] * over;
      wishZ -= this.wallZ[i] * over;
    }
    const want = Math.hypot(wishX, wishZ);
    const going = this.speed;
    // Along the way asked for; or, asked for nothing, along the way it goes.
    let ax = 0;
    let az = 0;
    if (want > 1e-6) {
      ax = wishX / want;
      az = wishZ / want;
    } else if (going > 1e-6) {
      ax = this.x / going;
      az = this.z / going;
    } else {
      this.x = 0;
      this.z = 0;
      return;
    }
    const along = this.x * ax + this.z * az;
    const sideX = this.x - ax * along;
    const sideZ = this.z - az * along;
    gather(along, want, dt);
    this.stepX += ax * ground;
    this.stepZ += az * ground;
    this.x = ax * paceAfter;
    this.z = az * paceAfter;

    const side = Math.hypot(sideX, sideZ);
    if (side > 1e-6) {
      const brake = CONFIG.player.momentum.brake;
      const t = Math.min(dt, side / brake);
      const kept = side - brake * t;
      const made = (((side + kept) / 2) * t) / side;
      this.stepX += sideX * made;
      this.stepZ += sideZ * made;
      this.x += (sideX * kept) / side;
      this.z += (sideZ * kept) / side;
    }
  }

  /**
   * A frame in the air, leaning `dirX, dirZ` (0..1 long). There is nothing to
   * push against, so what the body left the ground with is what it has: the
   * lean gathers a little, up to `airSpeed` that way, and never adds to a body
   * already going faster.
   */
  drift(dt: number, dirX: number, dirZ: number): void {
    const wasX = this.x;
    const wasZ = this.z;
    const m = CONFIG.player.momentum;
    this.toward(dirX, dirZ, m.airSpeed, m.airAccel * dt);
    this.stepX += ((wasX + this.x) / 2) * dt;
    this.stepZ += ((wasZ + this.z) / 2) * dt;
  }

  /**
   * The push of a jump, the way the body is asked to go. It is what carries
   * somebody standing against a rail over it, and nothing to a body already
   * jogging — or one still going the other way, which a jump does not turn.
   */
  leap(dirX: number, dirZ: number): void {
    if (this.x * dirX + this.z * dirZ < 0) return;
    const v = CONFIG.player.momentum.leapSpeed;
    this.toward(dirX, dirZ, v, v);
  }

  /** Adds up to `most` m/s along a direction, to `cap` that way and no faster overall. */
  private toward(dirX: number, dirZ: number, cap: number, most: number): void {
    const lean = Math.hypot(dirX, dirZ);
    if (lean < 1e-6) return;
    const ax = dirX / lean;
    const az = dirZ / lean;
    const short = cap * Math.min(1, lean) - (this.x * ax + this.z * az);
    if (short <= 0) return;
    const limit = Math.max(this.speed, cap);
    const add = Math.min(short, most);
    this.x += ax * add;
    this.z += az * add;
    const now = this.speed;
    if (now > limit) {
      this.x *= limit / now;
      this.z *= limit / now;
    }
  }

  /**
   * What the sweep made of `stepX`/`stepZ`. Each wall it met takes the pace INTO
   * it and nothing else, so a body running down a wall keeps the pace along it
   * and one that met it square stops.
   *
   * What is missing along the wall is ground the sweep dropped for being too
   * short, and is owed to the next frame; longer than it drops, something else
   * was in the way and it is gone.
   *
   * `grounded` because a body in the air is HELD by a wall and not stopped by
   * it: a jump at a parapet meets its face first and clears it a tenth of a
   * second later, on the pace it jumped with.
   */
  met(found: SweepFound, grounded: boolean): void {
    const askX = this.stepX;
    const askZ = this.stepZ;
    let owedX = 0;
    let owedZ = 0;
    this.walls = 0;
    if (found.walls > 0) {
      owedX = askX - found.x;
      owedZ = askZ - found.z;
      for (let i = 0; i < found.walls; i++) {
        const nx = found.wallX[i];
        const nz = found.wallZ[i];
        const missing = owedX * nx + owedZ * nz;
        if (missing > 0) {
          owedX -= nx * missing;
          owedZ -= nz * missing;
        }
        if (grounded) this.press(nx, nz, askX, askZ, found);
      }
      if (Math.hypot(owedX, owedZ) > SLIDE_DROPPED) {
        owedX = 0;
        owedZ = 0;
      }
    }
    this.stepX = found.kept ? owedX : owedX + found.x;
    this.stepZ = found.kept ? owedZ : owedZ + found.z;
  }

  /** One wall, `nx, nz` into it: takes the share of the pace that way that it stopped. */
  private press(nx: number, nz: number, askX: number, askZ: number, found: SweepFound): void {
    const into = this.x * nx + this.z * nz;
    const asked = askX * nx + askZ * nz;
    if (into <= 0 || asked <= 0) return;
    const share = Math.max(0, Math.min(1, (found.x * nx + found.z * nz) / asked));
    const left = into * share + CONFIG.player.momentum.lean;
    this.wallX[this.walls] = nx;
    this.wallZ[this.walls] = nz;
    this.wallPace[this.walls] = left;
    this.walls++;
    if (left >= into) return;
    this.x += nx * (left - into);
    this.z += nz * (left - into);
  }
}
