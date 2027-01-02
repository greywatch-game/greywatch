/**
 * config/lighting.ts — the dynamic light budget.
 * Owns: slot counts, ranges and the muzzle-flash budget. Contract:
 * `docs/rendering.md`.
 * Gotcha: cel materials read these as UNIFORMS. A Babylon `PointLight` never
 * lit a single cel-shaded mesh, and there is no scene to add one to.
 */

export const lighting = {
  /** Muzzle flash pulse: color, reach, brightness, and life in seconds. */
  muzzleColor: "#ffcf7a",
  muzzleRange: 14,
  muzzleIntensity: 2.6,
  muzzleLife: 0.07,
  /**
   * Transient pulses always win a shader light slot, so 16 bots firing at
   * once would saturate all 16 and black out the village's own lanterns.
   * Only the nearest few muzzle flashes get a light, and only up close.
   */
  muzzleBudgetPerFrame: 4,
  muzzleMaxDistance: 30,
  /**
   * The two heavier muzzles, stated as MULTIPLES of the flash above so a
   * retune of that one carries them with it: the shoulder launcher's
   * back-blast and a tank gun's report. Reach and life only — the brightness
   * is the rifle's, because a flash that is also brighter stops reading as a
   * flash (the explosion's own argument, below). Neither is budgeted: one is
   * two rockets a life and the other a shell every few seconds.
   */
  launcherFlash: { range: 1.8, life: 2 },
  cannonFlash: { range: 2.2, life: 2.5 },
  /**
   * A grenade going off. Unbudgeted, unlike the muzzle flashes above, and it
   * can be: there is one blast every few seconds at the very most, against
   * up to eighty muzzle flashes a second, so a transient slot for each one is
   * never the thing that blacks the village out. It is far brighter and far
   * longer than a muzzle flash for the obvious reason — for a third of a
   * second it is the only light in the valley that matters.
   */
  explosionColor: "#ffb45a",
  explosionRange: 28,
  explosionIntensity: 7,
  explosionLife: 0.34,
  /**
   * How much of a blast's brightness and life follows its `power` (a grenade
   * is 1, a tank shell `blastPower`). RANGE follows it whole, because that is
   * what a bigger fireball actually lights; these two are pulled toward 1
   * instead — a transient twice as bright and half again as long stops
   * reading as a flash and starts reading as somebody switching a lamp on.
   * The light at `power` is `x * (1 - share + share * power)`, so a grenade
   * is exactly the figures above.
   */
  explosionPowerIntensity: 0.4,
  explosionPowerLife: 0.25,
  /**
   * How much of a lightning flash reaches what can see the sky, as a share of
   * the flash its own key gets (`LightningStrikes`, `celGi`'s `giSkySeen`).
   * The key is one direction and throws the strike's shadows; this is the rest
   * of the sky lighting the street from everywhere at once, which is why an
   * alley under eaves stays dark while the square beside it goes white.
   */
  lightningFill: 0.45,
  /**
   * The player's own shoulder lamp, and at 0 there is none: the dark between a
   * map's fixtures is its atmosphere, and a light that follows the player
   * washes it out. A map that wants one states
   * `EnvironmentSpec.lighting.lampIntensity`; 1.6 is a full-strength lamp.
   */
  lampColor: "#ffd9a8",
  lampRange: 18,
  lampIntensity: 0,
  /** Above `Player.center` — a carried light rides the body, not the ground. */
  lampHeight: 1.45,
  /**
   * The kit screen's bench lamps — carried lights that exist only while a
   * weapon is on the loadout turntable, placed relative to the CAMERA
   * (`ahead`/`side`/`up`, metres) rather than anywhere in the world.
   *
   * They are here because the alternative is whatever the moon and the last
   * frame's fixtures happen to be doing to a gun held at hip height in a
   * dark village — and on the one screen whose entire job is to show you the
   * weapon, that is a black silhouette. The weapon's albedo is a night
   * game's albedo, so this is deliberately bright: `col = albedo * light` in
   * the cel shader, and a #2a-ish receiver needs light well past 1 before it
   * reads as metal rather than as a hole.
   *
   * **And no brighter than a day is, because this is where a FINISH is chosen**:
   * a gun has to come off this stage the colour it is then carried in. At twice
   * these figures walnut was orange here and brown in the hand, and every pale
   * finish was the same white. Judge a change against the same gun on Sarab.
   *
   * Two of them — a warm key above the weapon and a dimmer cool fill from
   * beyond it and below — because a single light flattens the model into one
   * tone, and the hard bands the shader quantises the light into need
   * something to vary across before they read as shape.
   *
   * The short range is load-bearing: the stage is a hole in the kit screen's
   * scrim, so anything these reach is visible behind the weapon.
   *
   * **The third one is BEHIND the eye, and it is there for the polish rather
   * than for the light.** A mirror hands back what is behind the CAMERA — a
   * plate facing you reflects the room at your shoulder, never the lamp in
   * front of it — so with two lamps both beyond the weapon, every reflection
   * a chrome finish could return landed on the faces turned away from the
   * screen. Photographed on this stage at a 13-degree highlight and again at
   * 60: nothing on any visible facet, on the one screen whose job is to sell
   * it. This one sits back and
   * off to the left of the eye, where the weapon's own faces bounce it
   * straight down the lens. It is dim and short-ranged because what it is for
   * is the gloss ladder's two mirrors (`graphics.spec.rifleChrome` and
   * `riflePlate`); on a matte finish it is a slight fill on the near faces and
   * nothing else.
   */
  kitLamps: [
    { ahead: 1, side: 0, up: 0.62, color: "#fff0dc", range: 3, intensity: 2.5 },
    { ahead: 1.6, side: 0.75, up: -0.25, color: "#a6bfe0", range: 3, intensity: 1.1 },
    { ahead: -0.3, side: -0.55, up: 0.3, color: "#dce8ff", range: 3, intensity: 1.3 },
  ],
} as const;
