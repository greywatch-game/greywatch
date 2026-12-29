/**
 * footPlant.ts — A drawn body's boots, put on the GROUND and kept there.
 * Owns: `FootPlant`, one a drawn body: where each boot was put down in the
 * world, the ground it was put on, the step a standing body takes to get its
 * feet back under it, and the legs folded again to all of that.
 * Invariants:
 * - **A boot with weight on it does not move**, over the ground or round on it,
 *   whatever the body over it does: it is held where it came down until the
 *   stride takes it up. What a solved pose has (`soldierGait.ts`) stands still
 *   for a body going steadily straight on; this is what is left, which is one
 *   that turns, starts, stops, or is between two speeds.
 * - **It is a PICTURE and no outcome may read it.** It writes the rig alone,
 *   after `animateSoldier`, on the page alone. A bot's muzzle is worked out of
 *   the pose BEFORE this (`Bot.muzzleWorld`), and it moves nothing on that path
 *   but the height of the hips, by the little a leg cannot reach.
 * - Everything eased is an exact exponential over the time it is handed, so a
 *   body stands the same at 30 fps and 144.
 * - **A stride is never waited for.** A boot in the air makes up what it is out
 *   by before it lands, so it lands where the stride wanted it.
 * Never: allocates per frame, moves a body, or casts a ray.
 * Contract: `docs/bots.md`, "Boots on the ground".
 */
import { clamp } from "../core/math";
import { BOOT } from "./bootRoll";
import { newBoot, type BootPose } from "./soldierGait";
import { poseLegs, type SoldierRig } from "./SoldierModel";
import { hipLimit, kneel, standLeg, type SoldierJoints } from "./soldierPose";

/** The floor at a point near a height, or null where there is none near it (`world/groundNear.ts`). */
export type BodyGround = (x: number, z: number, near: number) => number | null;

/** How fast a boot in the air makes up what it is out by, per second: gone before a sprint's next step. */
const CATCH_UP = 14;
/**
 * How fast a boot goes up and down with the ground under it, m/s: faster than a
 * sprinter's swings over the steepest bank there is, so it lies on a slope
 * exactly, and slow enough that a stair is a boot being lifted.
 */
const FEEL = 8;
/** How far past its toe a boot in the air looks for the next stair, m. */
const LOOK = 0.14;
/** How fast it turns to lie along the ground, per second. */
const LIE = 40;
/** How fast the hips come down for a leg that would not reach, and up again. */
const SINK = 14;
/** The most they come down, m: the head is where the round is told it is (`stanceEye`), and a helmet's width is all it may leave it by. */
const SINK_MOST = 0.12;
/** The furthest a boot may be left behind, m and radians: past it the boot is dragged, for a leg goes no further. */
const LEFT_BEHIND = 0.34;
const TURNED = 0.5;
/** The furthest a leg points off the chest, radians: inside the hips' range in `RAGDOLL_LINKS`, which a body can die at any point of. */
const OFF_CHEST = 1.33;
/** How far out of place a STANDING body's boot may be before it is picked up and put right, and how long that takes and how high it goes. */
const RESTLESS = 0.11;
const RESTLESS_TURN = 0.42;
const STEP_TIME = 0.26;
const STEP_HIGH = 0.06;
/** The steepest ground a boot lies along, radians. */
const SLOPE = 0.6;

/** One boot's hold on the world. */
interface Hold {
  /** Down, and where: the flat boot's ankle, which way it points, in the world. */
  held: boolean;
  x: number;
  z: number;
  yaw: number;
  /** How far that is from where the pose wants it, world axes. */
  offX: number;
  offZ: number;
  offYaw: number;
  /** The ground under it, world height, and how it runs up toward the toe. NaN until it has felt any. */
  ground: number;
  slope: number;
  /** There is no ground near it: a body in the air, whose boots go with it. */
  aloft: boolean;
  /** A corrective step's progress, 0..1, or -1 when it is taking none. */
  step: number;
  fromX: number;
  fromZ: number;
  fromYaw: number;
}

const newHold = (): Hold => ({
  held: false, x: 0, z: 0, yaw: 0, offX: 0, offZ: 0, offYaw: 0,
  ground: NaN, slope: 0, aloft: false, step: -1, fromX: 0, fromZ: 0, fromYaw: 0,
});

const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** The boot as it is to be stood, in the body's frame. */
const _boot: BootPose = newBoot();

export class FootPlant {
  private readonly holds: readonly [Hold, Hold] = [newHold(), newHold()];
  /** How far the hips are down for the lower boot, m. */
  private sink = 0;

  /** Lets go of the ground: a new life, a body the pool has had, a body that was not drawn. */
  reset(): void {
    for (const h of this.holds) {
      h.held = false;
      h.offX = h.offZ = h.offYaw = 0;
      h.ground = NaN;
      h.slope = 0;
      h.aloft = false;
      h.step = -1;
    }
    this.sink = 0;
  }

  /**
   * Stands `rig`, just posed from `j`, on its boots. `dt` seconds since the
   * last time; `ground` for a body near enough to be seen on uneven ground, and
   * null for one that is not, whose boots are held but stand level with it.
   */
  update(rig: SoldierRig, j: SoldierJoints, dt: number, ground: BodyGround | null): void {
    // Down on a knee neither leg is on these boots.
    if (j.kneel >= 1) {
      this.reset();
      return;
    }
    const root = rig.root;
    const yaw = root.rotation.y;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const feet = root.position.y - rig.centerHeight;
    const going = j.going > 0.5;
    const [a, b] = this.holds;

    for (let i = 0; i < 2; i++) {
      const h = this.holds[i];
      const boot = j.boots[i];
      const x = root.position.x + boot.x * c + boot.z * s;
      const z = root.position.z - boot.x * s + boot.z * c;
      const way = yaw + boot.yaw;
      this.hold(h, i === 0 ? b : a, x, z, way, boot.down && !h.aloft, going, dt);
      if (ground) this.feel(h, boot.down, x + h.offX, z + h.offZ, way + h.offYaw, feet, dt, ground);
      else {
        h.ground = NaN;
        h.slope = 0;
        h.aloft = false;
      }
    }

    // The hips come down until every boot with weight on it is reached.
    let over = 0;
    for (let i = 0; i < 2; i++) {
      if (!this.holds[i].held) continue;
      const h = this.place(i, j, s, c);
      over = Math.max(over, j.hips - hipLimit(i, j, _boot, h.offYaw, this.up(h, feet)));
    }
    this.sink += (Math.min(SINK_MOST, over) - this.sink) * (1 - Math.exp(-SINK * dt));

    // Folded again as the pose folded them, the knee going down last, so a body
    // halfway to kneeling comes off its boots by halves.
    j.bodyY = j.hips - this.sink;
    for (let i = 0; i < 2; i++) {
      const h = this.place(i, j, s, c);
      standLeg(i, j, _boot, h.offYaw, this.up(h, feet), h.slope);
    }
    kneel(j);
    poseLegs(rig, j);
  }

  /** Where boot `i` is to be stood into `_boot`, and its hold back. */
  private place(i: number, j: Readonly<SoldierJoints>, s: number, c: number): Hold {
    const h = this.holds[i];
    const boot = j.boots[i];
    _boot.x = boot.x + h.offX * c - h.offZ * s;
    _boot.z = boot.z + h.offX * s + h.offZ * c;
    _boot.lift = boot.lift + (h.step < 0 ? 0 : STEP_HIGH * Math.sin(Math.PI * h.step));
    _boot.pitch = boot.pitch;
    _boot.yaw = boot.yaw;
    _boot.down = boot.down;
    const chest = j.bodyR + j.torsoY - boot.yaw;
    h.offYaw = clamp(h.offYaw, chest - OFF_CHEST, chest + OFF_CHEST);
    return h;
  }

  /** How far the ground under a boot is over the body's own. */
  private up(h: Readonly<Hold>, feet: number): number {
    return Number.isNaN(h.ground) ? 0 : h.ground - feet;
  }

  /** One boot against where the pose wants it: held, carried, or stepping. */
  private hold(h: Hold, other: Readonly<Hold>, x: number, z: number, yaw: number, down: boolean, going: boolean, dt: number): void {
    if (h.step >= 0 && !going) {
      h.step = Math.min(1, h.step + dt / STEP_TIME);
      const k = 1 - h.step * h.step * (3 - 2 * h.step);
      h.offX = h.fromX * k;
      h.offZ = h.fromZ * k;
      h.offYaw = h.fromYaw * k;
      if (h.step < 1) return;
      h.step = -1;
      h.held = false;
    } else h.step = -1;

    if (!down) {
      h.held = false;
      const k = Math.exp(-CATCH_UP * dt);
      h.offX *= k;
      h.offZ *= k;
      h.offYaw *= k;
      return;
    }
    if (!h.held) {
      h.held = true;
      h.x = x + h.offX;
      h.z = z + h.offZ;
      h.yaw = yaw + h.offYaw;
    }
    h.offX = h.x - x;
    h.offZ = h.z - z;
    h.offYaw = wrap(h.yaw - yaw);
    const far = Math.hypot(h.offX, h.offZ);
    if (far > LEFT_BEHIND) {
      const k = LEFT_BEHIND / far;
      h.offX *= k;
      h.offZ *= k;
      h.x = x + h.offX;
      h.z = z + h.offZ;
    }
    if (Math.abs(h.offYaw) > TURNED) {
      h.offYaw = clamp(h.offYaw, -TURNED, TURNED);
      h.yaw = yaw + h.offYaw;
    }
    // One boot at a time, or a body turning on the spot hops.
    if (!going && other.step < 0 && other.held && (far > RESTLESS || Math.abs(h.offYaw) > RESTLESS_TURN)) {
      h.held = false;
      h.step = 0;
      h.fromX = h.offX;
      h.fromZ = h.offZ;
      h.fromYaw = h.offYaw;
    }
  }

  /** Takes the height and the run of the ground under a boot: at its heel and its toe, so it lies along a slope and across a stair. */
  private feel(h: Hold, down: boolean, x: number, z: number, yaw: number, feet: number, dt: number, ground: BodyGround): void {
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const heel = ground(x - s * BOOT.heel, z - c * BOOT.heel, feet);
    const toe = ground(x + s * BOOT.toe, z + c * BOOT.toe, feet);
    h.aloft = heel === null && toe === null;
    // One end over nothing is a ledge: the boot stands level on the other.
    const back = heel ?? toe ?? feet;
    const front = toe ?? heel ?? feet;
    const run = BOOT.heel + BOOT.toe;
    // A riser between the two is a step to stand on and not a slope to lie along.
    const steep = Math.atan2(front - back, run);
    const slope = Math.abs(steep) > SLOPE ? 0 : steep;
    let at = slope === 0 ? Math.max(back, front) : back + ((front - back) * BOOT.heel) / run;
    if (!down) {
      const next = ground(x + s * (BOOT.toe + LOOK), z + c * (BOOT.toe + LOOK), feet);
      // Over what the slope itself will bring it to, it is a riser.
      if (next !== null && next > at + Math.tan(SLOPE) * (BOOT.toe + LOOK)) at = next;
    }
    if (Number.isNaN(h.ground)) {
      h.ground = at;
      h.slope = slope;
      return;
    }
    h.ground += clamp(at - h.ground, -FEEL * dt, FEEL * dt);
    h.slope += (slope - h.slope) * (1 - Math.exp(-LIE * dt));
  }
}
