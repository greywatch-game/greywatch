/**
 * config/conquest.ts — flags, the capture meter, tickets and bleed.
 * Owns: the round's win condition and its clock. Read `docs/../CLAUDE.md`'s
 * Conquest rules section before changing the meter: ownership flips only by
 * crossing 0, and these numbers are what make that readable in play.
 */

/** Conquest round rules. */
export const conquest = {
  /**
   * Starting reinforcements per team. Sized against the drain below for a
   * round of roughly 12-15 minutes; deaths dominate the rate, so this is the
   * number most worth revisiting after real playtesting.
   */
  tickets: 400,
  /** Cost of one death. */
  ticketsPerDeath: 1,
  /** How often the flag-deficit bleed is applied (seconds). */
  bleedInterval: 3,
  /**
   * Tickets lost per interval, per flag the losing team is behind by: 20/min
   * when one flag down, 60/min when three down. Steep enough that ignoring
   * objectives loses the round, shallow enough that one bad push doesn't.
   */
  bleedPerFlagDeficit: 1,
  /** Radius of a control point's capture zone (metres). */
  captureRadius: 12,
  /**
   * Capture meter runs -1 (team 0 owns) .. +1 (team 1 owns) and moves at
   * this rate per second with one attacker present. Crossing 0 neutralizes,
   * so a flag must be swept through neutral before it flips.
   */
  captureRate: 0.07,
  /**
   * Extra capture rate per additional body, with diminishing returns — the
   * Nth attacker adds `captureRate * crowdFalloff^(N-1)`.
   */
  crowdFalloff: 0.55,
  /** Cap on the crowd bonus, so a whole squad can't instantly flip a flag. */
  maxCaptureMult: 2.6,
  /** Seconds between death and being allowed to redeploy. */
  respawnDelay: 8,
  /**
   * The side of the square a HOME spawn point is scattered over when it is
   * turned into a position (metres, so ± half this on each axis). A point is a
   * place rather than a coordinate — a team's whole reinforcement wave is sent
   * to the same three — so without this a squad redeploying together arrives
   * inside itself. A flag's spawn is an AREA instead (`spawnArea`), and falls
   * back to this where it has no ground to offer.
   *
   * It is the authority's copy that decides where a body actually is:
   * `SimCore.spawnPointFor` scatters and tells the client, and the client
   * places what it is told without a second helping.
   */
  spawnScatter: 6,
  /**
   * Where round a flag its reinforcements come back in, and what a spot is
   * asked before a body is put on it (`systems/SpawnGround.ts`).
   */
  spawnArea: {
    /**
     * How far from the flag a body may appear (metres). Out to the ring's edge
     * it is never used, so this has to clear the widest ring in the game (18 m)
     * by enough to leave a band worth hiding in: at 35 the poorest
     * flag in the game still has 800 cells of it.
     */
    radius: 35,
    /**
     * The longest WALK back to the flag, as a multiple of `radius`. What
     * keeps ground on the far side of a wall or a river, near as the crow
     * flies, from being this flag's.
     */
    maxDetour: 1.6,
    /**
     * How far off an enemy with a clear line to a spot rules it out (metres).
     * Short of the longest sightline on purpose: a body two hundred metres
     * off across an open map is not what anybody was aiming at, and every
     * metre here is a flag with less ground to give.
     */
    sight: 100,
    /** An enemy this near rules a spot out whether they can see it or not (metres). */
    enemyClear: 15,
    /** Room a fresh body is left by everybody already standing (metres). */
    bodyClear: 2,
    /** The same by a hull, measured from its middle: half a tank's diagonal and a body (metres). */
    hullClear: 6,
  },
  /**
   * Coming back in beside a SQUADMATE (`SimCore.squadmateFor`,
   * `SpawnGround.pickBeside`). What a spot is asked is `spawnArea`'s, but for
   * one thing: a mate with no hidden ground near them is no spawn at all, where
   * a flag settles for its safest.
   */
  squadSpawn: {
    /**
     * Seconds a body is UNDER FIRE for after a blow or a round going close by,
     * which is how long nobody may come back in on it. Long enough to outlast
     * the pauses in a firefight, short enough that getting behind a wall is
     * worth doing.
     */
    underFire: 4,
    /** How far from the squadmate a body may appear (metres). */
    radius: 15,
    /** The longest walk back to them, as a multiple of `radius`. */
    maxDetour: 1.6,
    /**
     * How far off the floor they may be and still be standing on it (metres):
     * a jump's height. Past it the ground under them is somewhere else — a
     * storey down from a roof no body can walk to.
     */
    groundReach: 1.5,
  },
} as const;
