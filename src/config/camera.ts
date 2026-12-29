/**
 * config/camera.ts — the look, the FOV and the recoil the eye sees.
 * Owns: sensitivity, the aimed transition, view punch and shake.
 * Gotcha: recoil decay here uses true `Math.exp(-rate * dt)` rather than the
 * frame-lerp idiom, because it moves where bullets go and burst climb must
 * not vary with frame rate.
 */

export const camera = {
  /** Mouse sensitivity (radians per pixel). */
  sensX: 0.0022,
  sensY: 0.002,
  /** Gamepad look speed (radians per second at full deflection). */
  stickSensX: 2.8,
  stickSensY: 1.8,
  /**
   * The rungs a player's look-sensitivity setting sits on, as MULTIPLIERS over
   * the four rates above. One ladder, used by both the mouse and the stick
   * setting (`Settings.mouseSensitivity` / `stickSensitivity`), applied by
   * `CameraSystem.setLookScale`.
   *
   * A multiplier rather than a rate per device, and one number rather than one
   * per axis, because the pairs above are a TUNED RATIO — the vertical is
   * deliberately slower than the horizontal on both devices, and a player who
   * can set the two independently is a player who can lose that ratio without
   * ever meaning to. Scaling both by one number moves the speed and keeps the
   * feel; it also means the ADS rates, which are derived from these through the
   * fitted optic's magnification, follow for free.
   *
   * **The spacing is geometric, not linear, because sensitivity is felt as a
   * RATIO.** A 0.1 step is a tenth at 1.0 and a fortieth at 4.0 — the same
   * keypress does something at one end of a linear ladder and nothing at the
   * other. These rungs are ~10% apart through the band players actually settle
   * in (0.6-2.0) and open up outside it, so the useful part is fine enough to
   * tune and the whole 12x range still fits in sixteen steps.
   *
   * **Sixteen is also a slider's worth**, which is what the settings screen
   * draws this as: the rungs are its detents, laid one per equal share of the
   * track, so an inch of drag is the same RATIO of look speed wherever it is
   * taken and the thumb has room to land where it was aimed. It is already
   * finer than the 1-10 sliders console shooters ship. A longer ladder would
   * cost the arrow keys, which step it one rung at a time.
   *
   * 1 must be on the ladder: it is the default, and it is the rate every other
   * number in this file was tuned against.
   */
  lookScales: [
    0.25, 0.35, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2, 2.5, 3,
  ] as const,
  /**
   * Eye height, standing. The camera sits here (first person), Player.eyePos
   * reports it, and bot line-of-sight checks against the player use it — one
   * number for all three, so what a bot can see is what you can see.
   * Crouching interpolates all three toward `player.crouchEyeHeight`; it is
   * the same number doing the same three jobs, just lower.
   */
  eyeHeight: 1.55,
  /**
   * Hip-fire vertical FOV (radians). The AIMED field of view is not here —
   * it belongs to whichever optic is fitted, so it lives in `sights` below
   * and is derived from that sight's magnification against this number.
   */
  fovHip: 0.95,
  /**
   * How fast the hip<->ADS blend converges (per second), before the fitted
   * sight's own `adsSpeedMult` is applied.
   */
  adsBlendSpeed: 10,
  /**
   * Pitch limits. Wider than the third-person camera's, which had to stop
   * before the shoulder rig clipped the ground or the sky: ±1.45 is ~83°,
   * far enough to check your feet and the rooftops without ever inverting.
   */
  pitchMin: -1.45,
  pitchMax: 1.45,
  /**
   * Head bob. The phase advances with travel, not with time, so it stops
   * dead when you do, over `strideScale` of the length a real stride has at
   * that speed (`Player.strideTurn`). Vertical runs at twice the lateral rate because a stride dips the head once
   * per FOOT and sways it once per PAIR. Deliberately small — this is a
   * shooter, and bob that reads as motion on a walk reads as nausea over a
   * round. It moves the rendered camera only: aimPitch/aimYaw never see it, so
   * bullets don't bob.
   */
  bobVertical: 0.026,
  bobLateral: 0.018,
  /**
   * How long the player's own stride is, of a measured one: **the number that
   * sets how fast your feet go**, in the bob and in the sound, and higher is
   * slower. At 1 it is what the soldiers on screen walk by, 3.1 steps a second
   * at a jog, and from inside a head that is tiny stepping: the eye has no legs
   * to see reaching, only the beat, and a quick beat is a light body. At this it
   * is 2.3 at a jog, 2.7 at a sprint and 2 in a crouch.
   */
  strideScale: 1.35,
  /**
   * ADS look sensitivity, as a multiplier on the hip-fire rates BEFORE the
   * fitted optic's magnification is divided out (see `sights`). Aiming
   * therefore moves the AIM across the SCREEN at a near-constant rate
   * whatever is bolted to the rail — a 3.5x scope that kept the hip-fire
   * rates would be unusable, and one tuned by hand per optic would drift.
   * The shipped holo is 1.6x, so these reproduce the 0.6 / 0.5 the camera
   * used when the sight was not a choice.
   */
  adsLookMouse: 0.96,
  adsLookStick: 0.8,
  /** Bob multiplier while aimed — braced, so nearly still. */
  bobAdsMult: 0.2,
  /**
   * Bob multiplier while crouched. The drive is a share of the stance's own
   * pace, so without this a crouch-shuffle at half a jog's bobs the head as
   * hard as one.
   */
  bobCrouchMult: 0.45,
  /** How fast the bob amplitude follows the movement input (per second). */
  bobSmooth: 7,
  /**
   * The landing absorb: what the eye does when the feet arrive. A jump used
   * to end with the camera simply stopping — zero vertical speed on the
   * contact frame, nothing to show for the fall — which reads as a dropped
   * frame rather than as an arrival. This is the knees, and it is meant to
   * be felt: a hard landing is not supposed to be smooth, it is supposed to
   * be brief and deliberate.
   *
   * A damped spring, given a downward VELOCITY at the impact and left to
   * find its way back, so the motion has weight on the way in and a small
   * rebound on the way out. At these numbers a plain jump (8.5 m/s down)
   * sinks the eye 6 cm over 67 ms, comes back through neutral by ~1 cm and
   * is settled inside half a second; the worst drop the map offers is 8.5 cm.
   * Deep enough to punctuate the jump, short enough not to cost a fight.
   */
  land: {
    /**
     * Impact speeds (m/s) between which the absorb ramps from nothing to its
     * full depth. `minSpeed` is under the sound's own threshold on purpose:
     * a small hop bends the knees visibly before it makes any noise.
     */
    minSpeed: 2.5,
    fullSpeed: 11,
    /** Downward speed (m/s) handed to the eye by a full-speed landing. */
    dipSpeed: 2.4,
    /** Spring frequency (Hz) and damping ratio (<1 rebounds; 1 does not). */
    frequency: 2.0,
    damping: 0.5,
    /** Nod and roll per metre of dip (rad/m): the chin and the weight. */
    nod: 0.55,
    roll: 0.35,
    /**
     * Multiplier on the nod and the roll while aimed — the dip is left at
     * full, because bending your knees is not something a sight prevents.
     * The rotations are what swing the picture off the (un-nodded) rounds,
     * so they are the half worth suppressing when it matters.
     */
    adsMult: 0.35,
  },
  /**
   * Concussion SHAKE: what a blast or a tank gun does to the picture on top of
   * the dip (`land`) and the punch. Those two are one event each — the eye
   * sinks once, the view is thrown once — and a pressure wave through the
   * ground and the body is not one event, it is a RATTLE. `core/cameraShake.ts`
   * is the model; `CameraSystem` and `VehicleCamera` each hold one, and Game's
   * `shakeFrom` decides which of the two a given event reaches.
   *
   * **Cosmetic, on the rendered picture only**, the same bargain as the punch
   * and the landing nod: nothing here reaches `aimPitch`/`aimYaw`, a gun's
   * orders or where a round goes.
   *
   * The unit is a GRENADE AT POINT BLANK, which is 1 — the blast's own
   * reference — so a tank shell's `blastPower` (1.85) is already what it is
   * worth here and nothing had to be stated twice.
   */
  shake: {
    /**
     * The envelope, as the view punch's two poles (s): the level chases the
     * drive over `rise`, and the drive bleeds away over `fall`. The rise puts
     * the peak ~55 ms after the event, three frames at 60 Hz — an amplitude
     * stepped up on one frame is a cut, not an arrival.
     */
    rise: 0.018,
    fall: 0.32,
    /**
     * Ceiling on the level, so a shell landing on a grenade's shake cannot
     * stack into a picture nobody can read. Stacking is otherwise additive: a
     * second blast inside the first one's tail adds to it rather than
     * restarting it.
     */
    max: 1.6,
    /** Peak angles (rad) at level 1, per axis. */
    pitch: 0.011,
    yaw: 0.009,
    roll: 0.02,
    /**
     * The rattle's base frequency (Hz). Each axis runs two partials off it at
     * incommensurate ratios, so it never repeats and never reads as a
     * vibrating motor. Held near 10 Hz on purpose: faster than ~15 Hz is two
     * samples a cycle at 60 Hz and reads as a buzz, which is the frame rule
     * `CONFIG.recoil.settle` states for the recoil.
     */
    frequency: 10,
    /**
     * Multiplier on all three angles through a sight — a rifle's ADS and a
     * gunner's optic both. The rotations are what swing the picture off the
     * rounds, the same half the landing's `adsMult` suppresses, and a
     * magnified picture magnifies the shake with it.
     */
    adsMult: 0.4,
    /**
     * How far a blast's shake reaches, in metres per unit of `power` — a
     * grenade is felt out to 28 m and a shell to 52, well past the dip's
     * `2 * blastRadius`, because the ground carries a thump further than the
     * air carries a shove. Falls off as the square of the distance's share of
     * it, so the rattle is violent up close and a tremor at the edge.
     */
    blastReach: 28,
    /**
     * What a tank's main gun hands its OWN crew, whoever pulled the trigger —
     * the driver's round and a gunner sitting beside a crewman's alike. On top
     * of `gun.cameraKick`, which is the boom being thrown up; this is the hull
     * ringing.
     */
    cannon: 0.85,
    /**
     * …and what the same report hands a body on foot beside the hull, at the
     * muzzle, falling off over `cannonReach` (m) as a blast does.
     */
    cannonNear: 0.7,
    cannonReach: 24,
    /**
     * What armour takes out of a blast's shake for the crew inside it. Most of
     * it survives on purpose: a shell against the hull you are sitting in
     * should be the hardest shake in the game, not the softest.
     */
    hullMult: 0.75,
  },
  /**
   * Hold sway: the wander of an aimed weapon that nobody's arms can hold
   * still. Everything else the camera does for show — the bob, the punch,
   * the landing nod — is kept out of aimPitch/aimYaw so the bullets never
   * see it. This one is the opposite on purpose: it is part of the aim, so
   * the sight picture and the point of impact drift TOGETHER. The weapon is
   * parented to the camera, so what you see is the world sliding behind a
   * reticle that stays on the axis — which is what a hold actually looks
   * like, and the only version that does not make the reticle lie.
   *
   * It is scaled by the ADS blend, so hip fire is untouched: a drift the
   * player has to fight while running around is nausea, not texture.
   *
   * Angular, and deliberately NOT normalised by magnification the way the
   * look rates are (see `adsLookMouse`). A sight magnifies your unsteadiness
   * along with everything else — that is the trade a 3.5x optic is asking
   * you to make, and the answer to it is crouching, a heavier weapon, or
   * standing still.
   */
  aimSway: {
    /**
     * Peak offsets (rad) at full weight, before the state multipliers. The
     * pitch term breathes; the yaw term runs at half its rate, which is what
     * makes the pair trace a slow figure-eight rather than a diagonal line.
     * ~0.33 deg and ~0.42 deg — at 3.5x that reads as about a degree of
     * screen movement, and at 25 m it is ~15 cm of point of aim.
     */
    pitch: 0.0045,
    yaw: 0.006,
    /**
     * Breathing rate (Hz) — ~14 a minute. The secondary terms are fixed
     * half-integer multiples of it (see `CameraSystem.update`), which is
     * what lets the phase wrap at 4pi without a discontinuity.
     */
    rate: 0.23,
    /**
     * Aiming on the move, off the bob's own drive: a body still coasting to a
     * stop is still moving. Aiming while walking is meant to cost something.
     */
    moveMult: 1.9,
    /** Crouched, with the elbows somewhere: the steadiest a player gets. */
    crouchMult: 0.55,
    /** How fast the weight follows a change of state (per second). */
    smooth: 3,
    /**
     * How fast the breath STOPS when an automatic string opens, and starts
     * again when it closes (per second, on the phase's rate — the wander holds
     * wherever it had got to rather than going anywhere).
     *
     * **A shooter does not breathe through a burst**, and when this game's did
     * it read as recoil going DOWN. The breath is a 4.3 s cycle, so a two- or
     * three-second string always rides a good part of one side of it — the
     * SMG's sway (`swayMult` 1.2) carried a held string's aim 0.6 deg down
     * with the recoil itself flat underneath, measured component by component
     * in the client, and the aim ended the string below where it began. The
     * reference footage holds a flat floor through 28 rounds.
     *
     * Only a weapon with a string holds it (`Player.stringed`), so the DMR, the
     * pistol and the bolt gun re-settle between rounds exactly as they always
     * did. 10/s stops it within about a round and a half of the rifle and
     * gives it back over a quarter of a second, which is not a step anybody
     * can see at a breath's speed.
     */
    holdEase: 10,
  },
} as const;
