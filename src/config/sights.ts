/**
 * config/sights.ts — the optics the player can fit.
 * Owns: the sight table (its keys ARE `SightId`). Contract: `docs/weapons.md`.
 * Gotcha: the table's ORDER is the loadout row, and `magnification` is the one
 * number the aimed FOV, look sensitivity and zoom compensation are derived
 * from. `eyeRelief` is the aimed stand-off — it lives here, not in `viewmodel`.
 */

/**
 * The optics the player can fit, and everything that differs between them.
 * The keys ARE the sight ids — `SightId` in `entities/sights.ts` is derived
 * from this table, so adding an optic here and a builder in `optics.ts` is
 * the whole job.
 *
 * Every sight fires the same bullets: damage, spread and recoil are the
 * rifle's, not the optic's. What an optic changes is what you can SEE and
 * how fast you can bring it to bear, which is the trade the loadout screen
 * is asking you to make.
 *
 * `magnification` is the one number the rest is derived from — the aimed
 * FOV (`2*atan(tan(fovHip/2) / magnification)`), the look sensitivity (see
 * `camera.adsLookMouse`) and the viewmodel's zoom compensation
 * (`viewmodel.adsMagReference`) all fall out of it. Holo is 1.6, which is
 * exactly the 0.62 rad the camera used before optics were a choice, so
 * fitting it reproduces the shipped weapon frame for frame.
 *
 * **Written in ascending magnification, because that order IS the loadout
 * row** — `SIGHT_IDS` is `Object.keys` of this table, and it is what the
 * buttons are drawn in and what left/right steps through. A sight inserted
 * out of order puts a 3.5x scope between two red dots.
 */
export const sights = {
  /**
   * A miniature reflex sight: one lit dot floating in an open frame, and
   * the least zoom in the kit. Nothing to line up and almost nothing in the
   * way — where the irons put a post and a ring in the picture, this puts a
   * dot on the target and leaves the rest of the frame alone. The cost is
   * that it is a sight to bring UP rather than a leaf already standing, so
   * the irons still beat it to the shoulder.
   */
  reflex: {
    name: "Reflex",
    magnification: 1.15,
    /**
     * Distance from the eye to the sight's own eye reference, aimed (m).
     *
     * This is half of a PAIR — `optics.ts` measures every dimension of the
     * sight against it, so the two only mean anything together. What the
     * eye sees through a sight is an angle: shorten this and the optic comes
     * down by the same factor, the sight picture is identical, and the thing
     * on the weapon is smaller. **So this is the number that sets how BIG an
     * optic is**, and each is the one that brings its optic to the size of
     * the real thing at the kit's 1.4 units a metre (`docs/weapons.md` has
     * the table). It is not the near plane's number:
     * `viewmodel.adsNearest` holds the eyepiece clear of that whatever this
     * says.
     *
     * An RMR's: a 24 x 19 mm window on a body 30 mm wide.
     */
    eyeRelief: 0.124,
    adsSpeedMult: 1.15,
  },
  /**
   * Irons: a rear aperture and a three-pronged front post. No glass at all, and
   * still the fastest to the shoulder — there is nothing to raise, which is
   * the one thing the reflex cannot match. What it costs is the picture: a
   * post that covers what it is aimed at and a ring around everything else.
   */
  iron: {
    name: "Iron",
    magnification: 1.35,
    /**
     * See `reflex.eyeRelief`. The irons stop here for a reason of their own:
     * nearer, the rifle's eye sits OVER its moulded cheek riser, and the
     * riser's top is a lit shelf under the ring.
     */
    eyeRelief: 0.24,
    /** Multiplier on `camera.adsBlendSpeed` — how fast it comes up. */
    adsSpeedMult: 1.2,
  },
  /** The shipped holographic sight: a lit ring and dot on a tube optic. */
  holo: {
    name: "Holo",
    magnification: 1.6,
    /** A tube dot's: a 28 mm window in a housing 36 mm across. */
    eyeRelief: 0.205,
    adsSpeedMult: 1,
  },
  /**
   * A 2x magnified dot: a short tube on one low mount with a small green dot
   * floating in it and nothing else. It sits between the holo and the prism at
   * both ends — a little more reach than the issued sight, a little quicker up
   * than the prism — and the green is the whole of what tells its picture
   * apart from every red reticle in the kit.
   */
  greenDot: {
    name: "Green Dot",
    magnification: 2,
    /**
     * Under the prism's, because a 2x carries less glass than a 2.5x and has
     * to be the smaller of the two on the rail: 40 mm across at the shade,
     * against the prism's 47.
     */
    eyeRelief: 0.124,
    adsSpeedMult: 0.94,
  },
  /**
   * A 2.5x prismatic sight with an etched chevron: a short one-piece body on
   * an integral mount, sitting between the holo and the scope at both ends.
   * It magnifies enough to make a body across the square a target rather
   * than a smudge, and keeps enough field to swing onto a second one.
   */
  prism: {
    name: "Prism",
    magnification: 2.5,
    /**
     * Short, and shorter than the picture alone would ask for. A prism is
     * built around a glass block rather than a long air path, and it is the
     * eye relief that pays for that: it is what keeps a 2.5x optic to a body
     * the length of the receiver's ejection port rather than a second scope —
     * 47 mm across and 71 long, a Primary Arms SLx's.
     */
    eyeRelief: 0.16,
    adsSpeedMult: 0.88,
  },
  /**
   * A 3.5x compact combat scope — an ACOG's short body and slant-cut hood —
   * with a black post reticle. Slow to raise and a
   * tunnel to look down, and the only thing on the rifle that will show you
   * a body at the far end of the valley.
   */
  scope: {
    name: "Scope",
    magnification: 3.5,
    /**
     * Short, and that is what makes it an ACOG rather than a drainpipe. The eye
     * looks down a real hollow tube here, so the front rim has to be as wide
     * as the view cone is where it stands: an eye held further back needs a
     * fatter tube for the same picture. Here the bell is 43 mm across.
     *
     * The shortest there is: `viewmodel.adsNearest` exactly, and the aimed
     * weapon is only ever drawn smaller than it is, never larger.
     */
    eyeRelief: 0.078,
    adsSpeedMult: 0.75,
  },
  /**
   * A 6x telescopic sight with a floating dot in a fine crosshair: the longest
   * reach on offer, and the last entry in this table for the reason the table
   * is written in this order.
   *
   * At 6x a man at 300 m subtends what a man at 50 m does through the irons,
   * which is the whole of what it buys — and the whole of what it costs is
   * that everything else is gone. The aimed field is 9.8 deg against the 3.5x
   * scope's 16.7, so a second target is not merely off-centre, it is outside
   * the tube; and a picture magnified six times is a HAND magnified six times,
   * which is why `swayMult` on the weapon this was built for is the lowest in
   * the game. Bring it up in a room and you are looking at a wall.
   *
   * It is the biggest thing bolted to any weapon here and it is still only a
   * 6x42's size: 57 mm across the bell, 34 at the tube, 29 cm long.
   */
  longScope: {
    name: "Long Scope",
    magnification: 6,
    /** See `reflex.eyeRelief`. */
    eyeRelief: 0.093,
    /** The slowest optic here by a distance, and the pair with the sniper's own
     *  0.5 is the slowest thing in the game into the shoulder. */
    adsSpeedMult: 0.62,
  },
} as const;
