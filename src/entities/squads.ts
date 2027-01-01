/**
 * squads.ts — Who is in a squad with whom.
 * Owns: the one rule that cuts a side into squads, off a roster SLOT. Pure: the
 * core, `server/` and the page share it, so a squad means the same three bodies
 * to the side that spawns them together and the side that draws them.
 * Invariants:
 *  - **A squad is a run of `CONFIG.bots.squadSize` slots in one team's block**,
 *    whoever sits in them. A person benches the bot in their slot and takes its
 *    place in its squad, so nobody is ever assigned to one.
 *  - **`blockWidth` is the slot table's width a team, never the map's roster**:
 *    the two differ in a server's match, whose table is the ceiling, and a
 *    squad cut with the wrong one puts team 1's slots in the wrong block. The
 *    core's is half its bot pool; the page's is `Welcome.blockWidth`.
 * And `MateState`, the words for whether a squadmate may be come back in on.
 * Never: reads who is alive, or where; that is its callers' to ask.
 */
import { CONFIG } from "../config";

/**
 * May a body come back in beside this squadmate, and if not why not: `open`,
 * `down` (dead), `hull` (in a vehicle), `fire` (under fire), or `exposed` (no
 * ground near them out of every enemy's sight). The core's to say
 * (`SimCore.squadOutlook`).
 */
export type MateState = "open" | "down" | "hull" | "fire" | "exposed";

/** Which of its own side's squads roster slot `slot` is in, 0 up. */
export function squadOf(slot: number, blockWidth: number): number {
  return Math.floor((slot % blockWidth) / CONFIG.bots.squadSize);
}

/** Are slots `a` and `b` two DIFFERENT places in one squad of one side? */
export function squadmates(a: number, b: number, blockWidth: number): boolean {
  return (
    a !== b &&
    Math.floor(a / blockWidth) === Math.floor(b / blockWidth) &&
    squadOf(a, blockWidth) === squadOf(b, blockWidth)
  );
}
