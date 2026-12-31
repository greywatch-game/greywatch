/**
 * server/validate.ts — Is the position a client just reported physically
 * possible?
 * Owns: the speed, ground and solid checks a BODY takes, the four a HULL takes,
 * and nothing else. It returns a verdict; `Match` decides what to do about it —
 * including which verdicts are refusals and which are lids, a distinction
 * `DriveVerdict` carries and `Verdict` has no need of.
 * Invariants: allocation-free, and holding nothing of its own — it runs once per
 * player per input tick and must not become a place that touches sockets,
 * rosters or rounds. What it has to remember between a body's samples is the
 * CALLER's (`BodyArc`), handed in and written only by an accepted step.
 *
 * This is what we bought instead of input replay. Clients simulate their own
 * `Player` exactly as they do offline and report where they ended up, which
 * costs nothing on the client and no refactor of `Player.update` — and the
 * price is that the server has to say what "impossible" means rather than
 * simply recomputing the answer. Three cheats are worth stopping and each has a
 * check here:
 *
 *   - **speedhack** — covering more ground than the fastest legal stance could
 *   - **teleport** — the degenerate case of the same check, over one tick
 *   - **noclip** — standing where the map is solid, or off the floor entirely
 *
 * What it deliberately does NOT stop is a player who cheats *within* tolerance:
 * someone moving at 1.19x sprint forever is invisible to this. That is the
 * accepted cost of trusting movement, and the tolerance below is the dial. It
 * is set for false negatives over false positives on purpose — a legitimate
 * player yanked backwards by a bad rejection has a worse experience than
 * everyone has from a cheat that buys 19% speed.
 */
import { Vector3, type Vector3Like } from "../src/math";
import { CONFIG } from "../src/config";
import type { GameMap } from "../src/world/MapBuilder";

export type RejectReason = "speed" | "ground" | "solid";

export interface Verdict {
  ok: boolean;
  reason?: RejectReason;
}

const OK: Verdict = { ok: true };

/**
 * Headroom on the speed check.
 *
 * A client's step is its own frame time, which is neither the server's tick nor
 * constant: a browser that stalls for 200 ms and then resumes legitimately
 * covers 200 ms of ground in one sample. The margin absorbs that, plus the
 * slope bonus of running downhill and the rounding in a float position that has
 * been through a socket.
 */
const SPEED_TOLERANCE = 1.35;

/**
 * How far over whatever is under it a body may be with no questions asked, in
 * metres. Higher than this it owes an account of itself: see `BodyArc`.
 */
const AIR_ALLOWANCE = 6;

/**
 * What the arc is given over a perfect one: `ARC_GRACE` seconds, because the
 * last sample with something under it can be a whole upload older than the jump
 * that left it, and `ARC_SLACK` metres for a stamp that sits a frame off the
 * position it names.
 */
const ARC_GRACE = 0.1;
const ARC_SLACK = 0.25;

/**
 * A body's last accepted sample, and how long it has been over a drop: the
 * height it was last at with something within `AIR_ALLOWANCE` under it, and the
 * seconds since. One per peer, kept by `Match` and written here.
 *
 * **It is what tells a fall from a flight.** A terrace on Skarnvik is 6 m with a
 * 1.1 m parapet along it, so an honest body steps off it 7.1 m over the ground;
 * a height alone calls that flying and holds the player on the parapet for as
 * long as they push. A body with nothing under it may be anywhere at or below
 * the highest jump it could have left on, and gravity brings that down through
 * a hoverer in about a second.
 */
export interface BodyArc {
  x: number;
  y: number;
  z: number;
  top: number;
  t: number;
}

/** An arc nothing has been accepted on: its first sample starts it. */
export function newBodyArc(): BodyArc {
  return { x: NaN, y: NaN, z: NaN, top: 0, t: 0 };
}

/** The highest a body can be `t` seconds after it was last at `top`. */
function arcHeight(top: number, t: number): number {
  const { jumpVelocity: v, gravity: g } = CONFIG.player;
  // Never the rising half: a body may leave the ledge late, at any point of it.
  const falling = Math.max(0, t - ARC_GRACE - v / g);
  return top + (v * v) / (2 * g) - (g * falling * falling) / 2 + ARC_SLACK;
}

/** How far below it before they have fallen through the world. */
const SINK_ALLOWANCE = 1.5;

/**
 * The fastest a player can legitimately travel, in m/s.
 *
 * Sprint is the only stance that beats a plain walk, and ADS and crouch are
 * both slower — so the ceiling is the sprint multiplier and nothing else needs
 * enumerating. Read from `CONFIG` rather than written out, so a balance change
 * to movement speed cannot silently turn every player into a suspected cheat.
 */
const MAX_SPEED = CONFIG.player.moveSpeed * CONFIG.player.sprintMult;

/**
 * Checks one reported step.
 *
 * `dt` is the elapsed CLIENT time between this sample and the last accepted
 * one. It is bounded by the caller (`Match.onStamp`: per sample, and in sum by
 * when the samples ARRIVED) — a client that claims a huge `dt` would
 * otherwise buy itself a proportionally huge legal step, which is the obvious
 * way to dress a teleport up as a lag spike.
 *
 * `arc` is this body's own, and is written only when the step is accepted.
 */
export function validateMove(
  map: GameMap,
  from: Vector3Like,
  to: { x: number; y: number; z: number },
  dt: number,
  arc: BodyArc,
): Verdict {
  // --- speed ---
  // Horizontal only. Vertical travel is gravity and jumping, whose bounds are
  // the ground check's business, and folding the two together would make a
  // legitimate fall down the terrace read as a speedhack.
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const travelled = Math.hypot(dx, dz);
  const allowed = MAX_SPEED * SPEED_TOLERANCE * dt;
  if (travelled > allowed) return { ok: false, reason: "speed" };

  // --- inside the world at all ---
  //
  // The BOUNDARY's extent, which is the play square's plus the borderland on a
  // map whose edge is open. Being outside the play square is not a cheat there
  // and must not be treated as one: it is ordinary ground with ordinary floor
  // under it, and what a player standing on it is doing is running out of time
  // — the leash's business, in `SimCore`, and nothing to do with whether
  // the step they just reported was possible. Past the borderland there is
  // genuinely nothing: no floor, no nav cell and four boundary colliders in
  // the way, so a position out there is a claim about a place that does not
  // exist.
  const half = map.size / 2 + map.margin;
  if (Math.abs(to.x) > half || Math.abs(to.z) > half) {
    return { ok: false, reason: "solid" };
  }

  // --- ground ---
  // The floor under the point, from the same `TerrainField` the client's own
  // ground probe reads. A player may be well above it (a jump, a roof, the
  // watchtower) but never appreciably below it.
  const floor = map.terrain.heightAt(to.x, to.z);
  if (to.y < floor - SINK_ALLOWANCE) return { ok: false, reason: "ground" };

  // How high it may be is asked of what is UNDER it, and that is the boxes the
  // client's own ground probe stands on, never the nav graph: the graph samples
  // one point a cell and leaves out what no bot walks, so it has no deck under
  // half a ship's rail and no parapet along a terrace. Asked of the graph, a
  // player walking that deck is 6.4 m over the ice and is refused every step.
  // Past the play square there are no boxes and the floor is the answer.
  const box = map.obstacles.groundAt(
    to.x,
    to.z,
    to.y + CONFIG.player.stepHeight,
    -Infinity,
  );
  const under = box !== null && box > floor ? box : floor;
  let top = to.y;
  let aloft = 0;
  if (to.y > under + AIR_ALLOWANCE) {
    // Over a drop. The arc runs on from the last accepted sample — or starts
    // here, for a body the round has put somewhere since (a spawn, a hull it
    // got out of), which is where `from` is not where the arc left it.
    const running = arc.x === from.x && arc.y === from.y && arc.z === from.z;
    top = running ? arc.top : from.y;
    aloft = (running ? arc.t : 0) + dt;
    if (to.y > arcHeight(top, aloft)) return { ok: false, reason: "ground" };
  }

  // --- solid ---
  // Sub-cell collision, the same structure the bots are pushed out of props
  // with. `resolve` reports whether the point had to move to be legal; if it
  // did, the client is standing inside something.
  const out = SCRATCH;
  const pushed = map.obstacles.resolve(to.x, to.y, to.z, CONFIG.nav.bodyRadius, out);
  if (pushed) {
    const slipped = Math.hypot(out.x - to.x, out.z - to.z);
    // A small push-out is ordinary — a player brushing a crate is inside its
    // radius by centimetres all the time, and `ObstacleField`'s own contract
    // calls the push a preference rather than a veto. Only a deep one means
    // somebody is standing in a wall.
    if (slipped > CONFIG.nav.bodyRadius) return { ok: false, reason: "solid" };
  }

  arc.x = to.x;
  arc.y = to.y;
  arc.z = to.z;
  arc.top = top;
  arc.t = aloft;
  return OK;
}


/**
 * Why a hull's reported step was not taken as sent.
 *
 * Two of them are REFUSALS — nothing a legitimate client runs can produce
 * either — and two are LIDS an honest pilot presses against every round. That
 * split is the whole of `validateDrive`'s policy, and it is stated in the type
 * because `Match` has to tell a liar from a pilot and the verdict is the only
 * thing that knows.
 */
export type DriveReason = "speed" | "climb" | "ceiling" | "bounds";

/**
 * What to do with one reported hull step.
 *
 * Three outcomes and not two, which is the whole difference between this and
 * `Verdict`: a hull step can be ACCEPTED AT A POSITION THAT IS NOT THE ONE
 * REPORTED. `ok` false is a refusal, `ok` true with `clamped` is "you may be
 * here and no further", and `ok` true without it is the ordinary case.
 *
 * **`x`/`y`/`z` are the position to APPLY** and are filled in on every outcome,
 * so no caller has to work out which of the three it is holding.
 */
export interface DriveVerdict {
  ok: boolean;
  /** Set on a refusal AND on a clamp; undefined only when nothing was wrong. */
  reason?: DriveReason;
  /** True when the position below is not the one that was reported. */
  clamped: boolean;
  x: number;
  y: number;
  z: number;
}

/**
 * How far over its ceiling a machine may be before it is refused any more
 * height, in metres.
 *
 * The flight model does not CLAMP altitude, it fades the commanded climb RATE
 * to nothing across `ceilingBand` — so a machine arriving at the lid under
 * power overshoots it slightly while the arrest runs. The collective is a
 * first-order lag on a proportional approach and settles about ten centimetres
 * past the lid at full stick; this is thirty times that, which leaves room for
 * the float in a position that has been through a socket and for the two sides
 * sampling the terrain one step apart.
 */
const CEILING_ALLOWANCE = 3;

/**
 * Checks one reported HULL step, from the person driving it.
 *
 * **The speed bound that knows what a player is sitting in.** A driver reports
 * where their tank ended up exactly as a body reports where it walked to, and
 * running that through `validateMove` would reject every honest driver in the
 * game at a stroke: the bound there is a sprint, and a tank at road speed
 * covers three times it.
 *
 * What is checked is the speed, the climb, the map's extent and the ceiling,
 * and that is deliberately all — the other two tests a body takes are wrong for
 * a hull rather than merely expensive:
 *
 *   - **No ground test.** `Vehicle.updateRemote` stands the reported hull on its
 *     own ten track contacts on THIS side, against the same colliders the
 *     driver used, so the authority never takes a client's word for a height
 *     in the first place. There is nothing left for a claim to be wrong about.
 *   - **No solid test.** A hull legitimately stands inside `map.obstacles`: it
 *     drives OVER the fences, the crates and the saplings a body has to walk
 *     around, which is what `climbHeight` is for. `resolve` would push it out
 *     of every one of them and read the push as a player standing in a wall.
 *
 * **THE FOUR CHECKS ARE NOT ONE KIND OF CHECK, and reading them as one cost a
 * round.** Speed and climb are things no legitimate client can produce, so they
 * are REFUSED. The extent and the ceiling are rules of the world the client
 * enforces too and presses against on purpose — a pilot holding the stick out
 * over the sea, a pilot at the top of the envelope — so they are LIDS: the step
 * is accepted at the boundary and `Match` tells the client where it actually
 * is.
 *
 * Refusing those two was the bug, and what made it unrecoverable is that a
 * refusal used to be SILENT. The driver's own hull is the one thing on a client
 * that is never posed from the wire — `Game.vehicleOrders.remoteFor` answers
 * null for it, which is the prediction — so nothing pulled the two copies back
 * together, and the next sample was measured against an authority hull that had
 * stopped moving. One refusal therefore latched: every later step failed the
 * speed bound by construction, and the pilot flew a ghost the authority had
 * parked, captured nothing, could not dismount, and was snapped across the map
 * by the first thing that took them out of the driver's chair.
 *
 * What that leaves uncovered is a driver who cheats within the tolerance, and
 * it is the same acceptance the body's check makes for the same reason — with
 * one thing in its favour here: a hull is the most conspicuous object on the
 * map, and it cannot go anywhere fifteen other people are not watching.
 *
 * **The verdict is a SHARED object** — `SCRATCH`'s rule one line down and for
 * the same reason. Read what you need from it before calling again.
 */
export function validateDrive(
  map: GameMap,
  /**
   * Where this hull was at the START of the step — the last sample this
   * driver reported and the authority ACCEPTED, and deliberately typed as a
   * bare `{x, y, z}` so that the accepted REPORT can be passed rather than the
   * hull itself. See `Match.onDrive`: the two are the same position on most
   * ticks and come apart on exactly the samples this would then refuse.
   */
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  dt: number,
  /**
   * The fastest THIS hull can legitimately travel, in m/s — its own
   * `VehicleSpec.drive.maxSpeed`, ahead rather than in reverse because the
   * check is on distance covered and has no opinion about which way the
   * vehicle was pointing.
   *
   * **Passed in rather than taken as the fastest kind on the map**, which is
   * the bound this used to be: with one kind that was the same number, and with
   * two it would hand every tank driver the truck's 18 m/s and a third of the
   * bound's whole point away. The caller has the hull in hand and its speed is
   * a fact about it.
   */
  maxSpeed: number,
  /**
   * The fastest this hull can GAIN HEIGHT under its own power, in m/s — a
   * rotor's own climb rate, or, on a tracked hull, what riding a grade up gives
   * it plus what `launchSpeed` lets it carry off the crest.
   *
   * `Vehicle.climbRate` resolves it once per hull, for the reason `maxSpeed` is
   * passed rather than assumed: the caller has the hull in hand and this is a
   * fact about it.
   */
  maxClimb: number,
  /**
   * How far over the heightfield this hull may CLIMB, or **null for one that
   * cannot leave the ground** — where the answer is "as high as the map goes",
   * and a map is full of legitimate high ground the field knows nothing about.
   * `validateMove`'s own note on its air allowance is the argument.
   *
   * **It bounds a climb and not an altitude**, which is the correction the
   * ceiling term below is written around.
   */
  ceiling: number | null,
): DriveVerdict {
  const v = DRIVE;
  v.ok = true;
  v.reason = undefined;
  v.clamped = false;
  v.x = to.x;
  v.y = to.y;
  v.z = to.z;

  // --- speed: a REFUSAL ---
  // Nothing running the drive model covers this much ground in one step, so a
  // sample that does is a claim rather than a mistake.
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (Math.hypot(dx, dz) > maxSpeed * SPEED_TOLERANCE * dt) {
    v.ok = false;
    v.reason = "speed";
    return v;
  }

  // --- the climb: a REFUSAL, and the same statement one axis up ---
  // A tracked hull's climb is what riding a grade up gives it plus what it may
  // carry off the crest, and the tolerance leaves it 65% of headroom over the
  // fastest rise the limiter in `standOnGround` can actually produce — so this
  // has never been able to refuse a legitimate tank, and it is stated for every
  // kind rather than for the one that needed it.
  //
  // **The DESCENT is deliberately not bounded**, which is the same acceptance
  // the body's own check makes on the same axis: falling is gravity's, a client
  // frame that ran long legitimately covers a lot of it, and a hull claiming to
  // have fallen is claiming to be somewhere lower than it was — which is not a
  // thing anybody cheats to do.
  if (to.y - from.y > maxClimb * SPEED_TOLERANCE * dt) {
    v.ok = false;
    v.reason = "climb";
    return v;
  }

  // --- the extent: a LID ---
  // The same reach a body is held to and for the same reason: past the
  // borderland there is no floor, no nav cell and four boundary colliders in
  // the way. A tank is not leashed — the nav graph and the hardstandings are
  // both inside the play square — but nothing here needs to know that, because
  // "there is nothing out there" is true whatever claims to be standing in it.
  //
  // Clamped rather than refused because a HELICOPTER reaches it in ordinary
  // flight: an island map runs its sea the better part of a kilometre past this
  // line, and the only thing that has ever stopped a pilot crossing it is the
  // leash, which is a countdown rather than a wall. This is the wall, and the
  // pilot is told about it on the sample they touch it rather than by being
  // quietly detached from the round.
  const half = map.size / 2 + map.margin;
  if (Math.abs(v.x) > half) {
    v.x = Math.sign(v.x) * half;
    v.clamped = true;
    v.reason = "bounds";
  }
  if (Math.abs(v.z) > half) {
    v.z = Math.sign(v.z) * half;
    v.clamped = true;
    v.reason = "bounds";
  }

  // --- the ceiling: a LID, and the one that has to be read carefully ---
  //
  // **`flight.ceiling` bounds a RATE and not a HEIGHT**, which is what an
  // altitude test gets wrong about it. The model fades the commanded climb to
  // nothing as the machine approaches its ceiling and never pulls the machine
  // down, so a helicopter cruising at the top of its envelope and crossing
  // ground that falls away — a ridge, a caldera wall, a coastline — is
  // legitimately far higher over the floor than `ceiling` and has done nothing
  // at all to get there. "No higher than `ceiling` over the heightfield" calls
  // that a cheat, and on a map whose floor runs from a volcanic apron down to a
  // sea bed it calls it a cheat within seconds of taking off.
  //
  // What IS true of the model is that a machine over its ceiling cannot GAIN
  // height, because the fade is zero up there. That is terrain-INDEPENDENT,
  // which is exactly what the altitude form was not: over flat ground it pins a
  // machine at its ceiling, and over falling ground it lets the gap open as
  // fast as the ground drops without ever refusing anything.
  //
  // Asked at `from` — the last place this hull actually WAS — so the rule is
  // asked about somewhere the authority agrees exists rather than about the
  // position being claimed. And it FREEZES the height rather than pulling it
  // down to the lid: a machine that is over its ceiling because the seabed went
  // past underneath it would be yanked out of the sky by a clamp toward the
  // floor, which is the failure this whole term exists to avoid.
  if (
    ceiling !== null &&
    v.y > from.y &&
    from.y - map.terrain.surfaceAt(from.x, from.z) > ceiling + CEILING_ALLOWANCE
  ) {
    v.y = from.y;
    v.clamped = true;
    v.reason = "ceiling";
  }

  return v;
}

/**
 * The verdict `validateDrive` hands back, reused so the path that runs at
 * `INPUT_HZ` per driver allocates nothing — `SCRATCH`'s rule below, and
 * `SimCore.applyDrive`'s, which writes into the object `remoteFor` has
 * already handed out for the same reason.
 */
const DRIVE: DriveVerdict = {
  ok: true,
  reason: undefined,
  clamped: false,
  x: 0,
  y: 0,
  z: 0,
};

/**
 * Reused so validation allocates nothing per player per tick.
 *
 * A real `Vector3` and not a `{x, y, z}` literal: `ObstacleField.resolve`
 * writes through `.set`, and a plain object silently has no such method.
 */
const SCRATCH = new Vector3();
