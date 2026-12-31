/**
 * kit/mining/walls.ts — A boarded wall declared and drawn in one: its colliders cut round its
 * doors and its open windows, and the boards, frames and leaves of `boards.ts` over them. For
 * the set's enterable houses. Part of the mining set: follows the contract in kit/core.ts.
 * Invariants: a hole in the drawing is the same hole in the colliders, because both are cut
 * from one list; a `mullioned` pane is in neither, and stops a round.
 * No two of its holes may stand over one another: it is cut along its length, a hole at a time.
 */
import type { Build, Hole, Side } from "../core";
import { type Boarding, type Pane, boarded, mullioned, openWindow, slidingDoor } from "./boards";

/** A wall's thickness, both leaves. */
export const WALL = 0.4;

export interface Door {
  h: Hole;
  /** Which way along the wall its leaf is run back. */
  slide: -1 | 1;
}

export interface Openings {
  doors?: readonly Door[];
  windows?: readonly Hole[];
  panes?: readonly Pane[];
}

export const hole = (u: number, w: number, y0: number, h: number): Hole => ({ u0: u - w / 2, u1: u + w / 2, y0, y1: y0 + h });

/** The wall whose centre plane is `plane` out on `side`, `-half` to `half` along it, `y0` to `y1`. */
export function walled(b: Build, m: Boarding, side: Side, plane: number, half: number, y0: number, y1: number, o: Openings = {}): void {
  const { doors = [], windows = [], panes = [] } = o;
  const alongX = side === "-z" || side === "+z";
  const out = side === "+x" || side === "+z" ? 1 : -1;
  const holes = [...doors.map((q) => q.h), ...windows].sort((q, r) => q.u0 - r.u0);
  const piece = (u0: number, u1: number, v0: number, v1: number): void => {
    if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return;
    const [u, y] = [(u0 + u1) / 2, (v0 + v1) / 2];
    if (alongX) b.block({ w: u1 - u0, h: v1 - v0, d: WALL, x: u, y, z: out * plane });
    else b.block({ w: WALL, h: v1 - v0, d: u1 - u0, x: out * plane, y, z: u });
  };
  let at = -half;
  for (const h of holes) {
    piece(at, h.u0, y0, y1);
    piece(h.u0, h.u1, y0, h.y0);
    piece(h.u0, h.u1, h.y1, y1);
    at = h.u1;
  }
  piece(at, half, y0, y1);
  boarded(m, side, plane, -half, half, y0, y1, holes, panes);
  for (const w of windows) openWindow(m, side, plane, w);
  for (const q of doors) slidingDoor(m, side, plane, q.h, q.slide);
  for (const q of panes) mullioned(m, side, plane, q);
}
