/**
 * config/player.ts — the player's own body, movement and vitals.
 * Owns: speeds, momentum, the crouch, the ground probe, health and regen.
 * Gotcha: `eyeHeight` is also the point bots test LOS against, and the crouch
 * must move `Player.center` the same half metre or crouching makes you
 * EASIER to kill. See the first-person section in CLAUDE.md.
 */

export const player = {
  maxHealth: 100,
  /**
   * Realistic infantry pace: a loaded combat jog is ~4 m/s. The original
   * 8 m/s read as a full sprint and made the village feel small.
   */
  moveSpeed: 4.6,
  /**
   * How a body gets to those speeds and comes off them (`entities/Momentum.ts`),
   * and the whole of what makes it weigh something: the paces themselves are a
   * real soldier's. Rates are m/s², speeds m/s. **These are the first numbers
   * to reach for if the player feels sluggish (raise) or weightless (lower).**
   */
  momentum: {
    /** Gathering pace up to a jog: 0 to 4.6 m/s in a fifth of a second. */
    accel: 22,
    /**
     * …and past it. A sprint is BUILT, a third of a second on top of the jog
     * under it, so breaking cover at a run is a thing to have started already.
     */
    sprintAccel: 7.5,
    /**
     * Shedding it: a jog stops in 0.38 m and a sprint in 0.85. Also how fast a
     * body turning a corner loses the way it was going. Above `accel`, since
     * stopping is the half that has to be trusted at the edge of cover.
     */
    brake: 28,
    /**
     * In the air there is nothing to push against: a lean gathers this much, up
     * to `airSpeed` that way, and never brakes. Enough to come down on the far
     * side of a rail, not enough to turn round over it.
     */
    airAccel: 5,
    airSpeed: 2.2,
    /**
     * What a jump leaves with, at least, the way the stick is held. **What
     * carries a body standing against a rail (1.1 m) or a parapet (1.0) over
     * it**, which is the only way across either: lower it and they are walls.
     */
    leapSpeed: 2.6,
    /** What a wall leaves of the pace into it — see `Momentum`'s header. */
    lean: 1,
  },
  /**
   * Going sideways and going backward, as shares of going forward. The
   * directions between are the ellipse through them, so nothing steps.
   */
  strafeMult: 0.85,
  backMult: 0.7,
  /** Movement speed multiplier while aiming down sights, eased in with the sight. */
  adsMoveMult: 0.55,
  /**
   * Sprint multiplier: 6.9 m/s, an honest loaded sprint. Crossing the
   * 240 m map takes ~35 s at it (vs ~52 s jogging), so this stays
   * traversal necessity rather than a feature. Firing is blocked while
   * sprinting, and until the weapon is back up out of the carry.
   */
  sprintMult: 1.5,
  /**
   * What the weapon in the hands takes off every pace, per rifle's weight over a
   * rifle (`weapons[id].mass`): the machine gun jogs at 0.86 of it and nothing
   * is faster for being lighter, so `server/validate.ts`'s ceiling stands. The
   * one in the hands and not the one on the sling, which is a reason to draw the
   * sidearm that has nothing to do with shooting it.
   */
  loadSlows: 0.11,
  /**
   * The carry a sprint puts the weapon in, in seconds: how long it takes to go
   * across the body, and how long to come back up. **Nothing fires until it is
   * up** (`Player.tryShot`), so `raise` is what running costs a gunfight. It is
   * the rifle's, divided by the weapon's own `adsSpeedMult`: the pistol is up in
   * 0.14 s and the machine gun in 0.4.
   */
  sprintCarry: { lower: 0.3, raise: 0.22 },
  jumpVelocity: 8.5,
  gravity: 22.0,
  height: 1.8,
  radius: 0.45,
  /**
   * The body sphere every incoming round is tested against, about
   * `Player.center`. Smaller than the bots' `bots.hitRadius` (0.75) — the one
   * asymmetry in the hit model, and it is in the player's favour.
   *
   * Here rather than as a literal in `Player.ts` because `combat.headRadius`'s
   * own reasoning is written against it: the head sphere has to sit INSIDE this
   * one or it becomes a candidate of its own in the nearest-hit search instead
   * of an upgrade to a body hit that already landed.
   */
  hitRadius: 0.7,
  /**
   * Crouch — held on Ctrl, latched by `C` or the pad's B (see
   * `InputManager.crouch`). It costs speed for a lower profile and a
   * steadier gun. Two numbers do the real work and they must move together:
   *
   * `crouchEyeHeight` is where the camera goes, where `Player.eyePos`
   * reports, and therefore what bots test line of sight against and aim at —
   * the same one-number-for-all-three rule the standing `camera.eyeHeight`
   * follows. That is what makes crouching behind a waist-high wall actually
   * break contact instead of just looking like it does.
   *
   * `crouchCenterHeight` moves the hit sphere down with it. Skip it and
   * crouching makes you EASIER to kill, not harder: bots aim at `eyePos`, so
   * a dropped eye against an unmoved sphere puts every shot through the
   * middle of the target instead of grazing its top. Standing, the sphere's
   * top (0.9 + 0.7) sits 0.05 m above the eye; crouched, 0.4 + 0.7 keeps the
   * same relation, so the profile shrinks by the half-metre the eye dropped
   * and nothing is visible-but-unhittable (or the reverse).
   */
  crouchEyeHeight: 1.05,
  crouchCenterHeight: 0.4,
  /** Movement multiplier while crouched — a shuffle, not a walk. */
  crouchMoveMult: 0.5,
  /**
   * Spread multiplier while crouched. Applied to the whole spread, bloom
   * included, so a braced stance is worth taking in a firefight and not
   * only for the cover. Modest on purpose: crouch is not a second ADS.
   */
  crouchSpreadMult: 0.7,
  /** How fast the stance blend converges (per second). */
  crouchBlendSpeed: 12,
  /**
   * Health regeneration, Battlefield-style: none for `regenDelay` seconds
   * after taking a hit, then `regenRate` per second back to full.
   *
   * Not optional. With sixteen hostile bots and no medics, a 100 HP pool that
   * never refills means a player who wins a fight is left too weak to take
   * the next one, and the round becomes a respawn queue.
   */
  regenDelay: 5,
  regenRate: 18,
  /**
   * The aim kick a hit puts on the player, per point of damage taken.
   *
   * Bots have had this since they existed — `bots.combat.flinchTime` slows
   * them and `flinchKick` knocks their aim off — and the player had nothing
   * but a vignette and an arc, both of which say "you were hit" without ever
   * costing the shot you were in the middle of taking. This is the same fact
   * from the other side.
   *
   * A 25-damage bot round asks for 0.0275 rad, which is 1.6 deg up — about
   * one and a half of your own rifle's springy kick, so it reads as a blow
   * without taking the fight away. Yaw is half of it and randomly signed: a
   * round throws a muzzle up far more than it throws it sideways, and a
   * signed-by-bearing yaw would let a player read the shooter's direction off
   * their own view kick, which is what the damage arcs are for.
   *
   * A 90-damage grenade asks for 0.099 rad and is caught by `recoil.maxPitch`
   * (0.17) on the way in, so nothing here needs its own ceiling.
   */
  flinchPitchPerDamage: 0.0011,
  flinchYawPerDamage: 0.0005,
  /**
   * Suppression: what rounds cracking past do to the player, and it is
   * deliberately the smallest version of this feature that still means
   * something.
   *
   * It reaches ONE thing — the aimed hold sway — and nothing else. No blur,
   * no vignette, no desaturation, no spread penalty. Suppression that
   * obscures the screen takes information away from a player who is already
   * losing the exchange, which is the whole reason the mechanic has the
   * reputation it does; an aimed weapon that gets less steady while rounds go
   * past is the same pressure made out of something that can be answered —
   * break the sightline, or crouch, which `camera.aimSway.crouchMult` already
   * rewards. Hip fire is untouched for free, because the sway itself rides
   * the ADS blend.
   *
   * `suppressPerMiss` saturates at 1 rather than accumulating: being shot at
   * by three men is being shot at. At 0.35 a single round is a twitch and
   * sustained fire holds it near the ceiling. At `suppressSwayMult` 0.5 that
   * ceiling is half again the wander of a standing shot — noticeable on a
   * scope, barely there down irons, which is the right way round.
   *
   * **`suppressSwayMult: 0` disables the feature outright**, and it is the
   * first knob to reach for if it reads as fighting the player rather than
   * pressuring them.
   */
  suppressPerMiss: 0.35,
  suppressDecay: 0.6,
  suppressSwayMult: 0.5,
  /**
   * Downward ground probe. Replaces the old flat-plane clamp so the chapel
   * terrace, barn ramp, and footbridges are standable.
   */
  groundProbeLength: 3.0,
  /** Largest rise the probe will snap up onto without a jump. */
  stepHeight: 0.6,
  /**
   * How fast a body is pushed back out of something it has ended up inside,
   * m/s. See `Player.freeFromProps`.
   *
   * Fast enough that the state is over inside a tenth of a second — a body
   * half inside a rail is a bug being corrected, not a movement the player
   * made, and every frame of it is a frame they are welded in place. Slow
   * enough that the correction reads as being shoved off the thing rather
   * than teleporting: at 8 m/s the deepest overlap a body-width prop can
   * produce takes four frames at 60 Hz, and a body that has sunk into
   * something much bigger slides out instead of jumping across the room.
   *
   * `vehicles.*.drive.freeRate` is the same number for a hull, and the two
   * are deliberately separate: a seven-metre tank moved sideways at a body's
   * rate is a teleport.
   */
  freeRate: 8,

  /**
   * The death cam: what happens between the round that killed you and the
   * deploy map.
   *
   * It is NOT extra time in the penalty box. `time` is subtracted from
   * `conquest.respawnDelay` when the deploy screen finally opens, so a life
   * still costs eight seconds end to end and the only thing that changed is
   * what fills the first four of them. Lengthening this without that subtract
   * turns a piece of feedback into a punishment.
   *
   * The round keeps running underneath — bots fight, tickets bleed, the
   * ragdoll falls — because a death cam over a frozen world is a screenshot.
   * That is also why it is its own game state rather than a lid: a pause
   * stops everything and this must not.
   */
  deathCam: {
    /** Seconds spent watching the body before the deploy map comes up. */
    time: 4,
    /**
     * Seconds to ease from the eye out to the orbit pose. The camera leaves
     * from exactly where the player was looking, so the cut reads as being
     * knocked out of your own head rather than as a jump to a second camera.
     */
    riseTime: 0.9,
    /**
     * Where the orbit sits, relative to the BODY — not to the ground.
     *
     * The camera looks at the corpse's own chest joint and frames itself off
     * that, which is what makes the shot work at both ends of the fall
     * without a second set of numbers: a standing body puts the chest at
     * ~1.1 m and a fallen one at ~0.3 m, and the camera comes down with it.
     */
    distance: 3.4,
    height: 1.6,
    /**
     * How fast the frame follows the body (per second). The chest of a
     * tumbling ragdoll is not a smooth path, and a camera welded to it
     * inherits every bounce; this is slow enough to read as a hand holding
     * the shot and fast enough not to lose a body that rolls down a bank.
     */
    followRate: 6,
    /**
     * Orbit rate, rad/s. Slow enough to read as drift: at 0.22 the whole
     * four seconds is a little over 50 degrees, which is a change of angle
     * rather than a lap.
     */
    orbitRate: 0.22,
    /**
     * The pull-in. Dying against a wall is the normal case, not the corner
     * case — a camera that fell back through the stonework would spend the
     * whole cam inside it, looking at the inside of the world.
     *
     * One ray per frame from the body outward, which was affordable precisely
     * because `Player.probeGround` — then the frame's most expensive pick —
     * is NOT running while the player is dead. The probe is analytic now, so
     * this is simply the only whole-scene pick the death cam makes.
     * `wallMargin` keeps the near plane out of the masonry; `minDistance` is
     * the floor the pull-in stops at, below which the camera is inside the
     * body instead.
     */
    wallMargin: 0.3,
    minDistance: 0.9,
  },
} as const;
