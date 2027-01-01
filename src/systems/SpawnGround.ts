/**
 * SpawnGround.ts — Where round a flag, or beside a squadmate, a body comes back
 * in: the ground each offers, and the draw that picks a spot nobody is looking at.
 * Owns: one list of standable spots per control point, built once a round from
 * the finished world (`build`), the pick over it (`pick`), and the same pick
 * over the ground round a body that moves (`pickBeside`).
 *
 * **Why an AREA and not a point**: a flag's spawn is one authored position, so
 * a player who had learned it could aim at it and shoot whatever appeared. The
 * area alone does not close that — one enemy standing near a flag sees a third
 * of the ground round it, and most of it at an open one — so a spot is DRAWN
 * and then asked who can see it.
 *
 * Invariants:
 *  - **A spot is proved when it is built, never when it is drawn**: standable
 *    in the nav graph, walkable from the flag, out of every capture ring, out
 *    of the water, and clear of every collider at a body's own radius. So a
 *    draw is an index and a body is never put down inside something.
 *  - **The spots are nav cell CENTRES**, because a centre is where the graph
 *    measured the height; jittering one inside its cell would owe both
 *    questions again.
 *  - Every draw is the caller's `Rand` — the round's spawn stream — so a round
 *    is still a function of its seed.
 *  - **A watched spot is only ever used where every spot is watched**: the pick
 *    draws without repeats until one is clear, however few are. And it DRAWS
 *    rather than walking the list, because a walk meets a hidden corner at the
 *    same cell every time, and that is a point to aim at again.
 *  - **A flag with a body to place always places it.** Ground that is watched
 *    everywhere answers with the spot whose nearest watcher is farthest, and
 *    only a flag with no ground, or none a body could stand on for the crowd,
 *    answers null — which the caller reads as the authored point.
 *  - **A squadmate's ground is not settled for.** Where all of it is watched
 *    `pickBeside` answers null and the body comes back somewhere else: a mate in
 *    an enemy's view is a mate nobody may come back in on. Who may be asked for
 *    at all is the core's (`SimCore.squadmateFor`).
 *  - Home spawns are not here: they are behind the lines, three to a side.
 * Never: draws from `Math.random`, reaches another system (what it asks of the
 * fight is `SpawnGroundCtx`, wired by `SimCore`), or writes to the map.
 */
import { CONFIG } from "../config";
import { OTHER_TEAM, type Combatant, type Team } from "../entities/Combatant";
import type { Vehicle } from "../entities/Vehicle";
import { Vector3, type Vector3Like } from "../math";
import type { GameMap } from "../world/MapBuilder";
import { FLOW_UNREACHED, type FlowField, type NavGrid } from "../world/NavGrid";
import type { RayHull } from "../world/RayWorld";
import type { SpawnPick } from "./ConquestSystem";
import type { Rand } from "./RoundRandom";

/** What the pick asks of the fight. */
export interface SpawnGroundCtx {
  /** Everybody `team` may shoot at — the living enemies on foot, and the hulls. */
  hostiles(team: Team): readonly Combatant[];
  /** Every hull on the map, of either side, wrecks included. */
  hulls(): readonly Vehicle[];
  /** The bots' own line of sight, with a hull taken out of its own answer. */
  visible(from: Vector3Like, to: Vector3Like, skip: RayHull | null): boolean;
}

/** The most cells of the walk to the flag a fresh body looks down. */
const LOOK_CELLS = 10;

/** Scratch: a spot, its eye, a query's answer, and a place along a walk with its eye. */
const _spot = new Vector3();
const _eye = new Vector3();
const _out = new Vector3();
const _walk = new Vector3();
const _look = new Vector3();

export class SpawnGround {
  /** Per control point, its spots as x, y, z triples, in the order `pick` last left them. */
  private readonly spots = new Map<string, Float32Array>();
  private map: GameMap | null = null;

  constructor(private readonly ctx: SpawnGroundCtx) {}

  /**
   * Finds every flag's ground on `map`. Once a round, off the finished world:
   * after the nav graph's fields are built, and before anybody is placed.
   */
  build(map: GameMap): void {
    this.map = map;
    this.spots.clear();
    const c = CONFIG.conquest.spawnArea;
    const cell = CONFIG.nav.cellSize;
    const reach = Math.ceil(c.radius / cell);
    // The walk is what separates "round the flag" from "over the wall from
    // it": ground a body would have to circle a block to come back from is not
    // this flag's.
    const maxSteps = (c.radius * c.maxDetour) / cell;
    for (const cp of map.controlPoints) {
      const field = map.nav.field(cp.id);
      if (!field) continue;
      const found: number[] = [];
      for (let i = -reach; i <= reach; i++) {
        for (let j = -reach; j <= reach; j++) {
          const s = map.nav.surfaceAt(cp.pos.x + i * cell, cp.pos.y, cp.pos.z + j * cell);
          if (s < 0 || field.dist[s] === FLOW_UNREACHED || field.dist[s] > maxSteps) continue;
          const at = map.nav.positionOf(s, _spot);
          if (Math.hypot(at.x - cp.pos.x, at.z - cp.pos.z) > c.radius) continue;
          if (!usable(map, at)) continue;
          found.push(at.x, at.y, at.z);
        }
      }
      this.spots.set(cp.id, new Float32Array(found));
    }
  }

  /** How many spots a flag offers. For the checks; nothing in a round asks. */
  count(pointId: string): number {
    return (this.spots.get(pointId)?.length ?? 0) / 3;
  }

  /**
   * A spot near flag `pointId` for a body of `team`, facing the way it would
   * walk to the flag, or null when the flag has none to give.
   *
   * The first drawn spot no enemy can see or is close to; where the flag has
   * none, the spot whose nearest such enemy is farthest away. Nearly every pick
   * is over in a draw or two. The rare one that goes through the whole list is
   * kept cheap by `nearestThreat` giving a spot up at the first enemy that
   * makes it no better than the best so far.
   */
  pick(pointId: string, team: Team, rand: Rand): SpawnPick | null {
    const spots = this.spots.get(pointId);
    if (!this.map || !spots) return null;
    const { nav, controlPoints } = this.map;
    const drawn = this.draw(spots, team, rand);
    if (!drawn) return null;
    const field = nav.field(pointId)!;
    const flag = controlPoints.find((p) => p.id === pointId)!.pos;
    return { pos: drawn.pos, yaw: this.facing(drawn.pos, flag, (at) => stepDown(nav, field, at)) };
  }

  /**
   * A spot near a squadmate standing at `mate` for a body of `team`, facing the
   * way it would walk to them, or null when they have none that is hidden.
   *
   * The ground is found when it is asked for, a mate being wherever they are:
   * everything within a short WALK of them, so it is never through a wall or a
   * floor up, each spot asked what `build` asks a flag's.
   */
  pickBeside(mate: Vector3Like, team: Team, rand: Rand): SpawnPick | null {
    const map = this.map;
    const walk = this.walkTo(mate);
    if (!map || !walk) return null;
    const { nav } = map;
    const spots: number[] = [];
    for (const s of walk.surfaces) {
      const at = nav.positionOf(s, _spot);
      if (this.near(mate, at) && usable(map, at)) spots.push(at.x, at.y, at.z);
    }
    const drawn = this.draw(spots, team, rand);
    if (!drawn || drawn.danger !== Infinity) return null;
    const { pos } = drawn;
    let i = walk.surfaces.indexOf(nav.surfaceAt(pos.x, pos.y, pos.z));
    return {
      pos,
      yaw: this.facing(pos, mate, (at) => {
        i = walk.toward[i];
        if (i < 0) return false;
        nav.positionOf(walk.surfaces[i], at);
        return true;
      }),
    };
  }

  /**
   * Would `pickBeside` find `mate` a spot this instant? Nearest first and done
   * at the first one, and it draws from no stream, so it may be asked as often
   * as a screen wants to know.
   */
  openBeside(mate: Vector3Like, team: Team): boolean {
    const map = this.map;
    const walk = this.walkTo(mate);
    if (!map || !walk) return false;
    const foes = this.ctx.hostiles(team);
    const friends = this.ctx.hostiles(OTHER_TEAM[team]);
    for (const s of walk.surfaces) {
      const at = map.nav.positionOf(s, _spot);
      const { x, y, z } = at;
      if (!this.near(mate, at) || !usable(map, at)) continue;
      if (this.crowded(foes, friends, x, y, z)) continue;
      // `beat` of 0: nothing is nearer than that, so it says how far the
      // nearest threat is and stops at none.
      if (this.nearestThreat(team, foes, x, y, z, 0) === Infinity) return true;
    }
    return false;
  }

  /** The ground a short walk from a squadmate at `mate`, or null off the graph. */
  private walkTo(mate: Vector3Like): { surfaces: number[]; toward: number[] } | null {
    const c = CONFIG.conquest.squadSpawn;
    const steps = (c.radius * c.maxDetour) / CONFIG.nav.cellSize;
    return this.map?.nav.walkAround(mate, steps, c.groundReach) ?? null;
  }

  private near(mate: Vector3Like, at: Vector3Like): boolean {
    return Math.hypot(at.x - mate.x, at.z - mate.z) <= CONFIG.conquest.squadSpawn.radius;
  }

  /**
   * One of `spots` (x, y, z triples, reordered by the draw) for a body of
   * `team`: the first drawn that is free and that no enemy can see or is close
   * to, or else the free one whose nearest such enemy is farthest away. `danger`
   * is how far that enemy is, Infinity when there is none.
   */
  private draw(
    spots: Float32Array | number[],
    team: Team,
    rand: Rand,
  ): { pos: Vector3; danger: number } | null {
    const n = spots.length / 3;
    // Asked once, not per draw: nobody moves while a spot is being chosen.
    const foes = this.ctx.hostiles(team);
    const friends = this.ctx.hostiles(OTHER_TEAM[team]);
    let best = -1;
    let bestDanger = -1;
    for (let t = 0; t < n; t++) {
      // Drawn without repeats: each one is swapped down out of the way, so the
      // rest of the list is what is left to draw from.
      const i = t * 3;
      swapSpots(spots, i, (t + Math.floor(rand() * (n - t))) * 3);
      const x = spots[i];
      const y = spots[i + 1];
      const z = spots[i + 2];
      if (this.crowded(foes, friends, x, y, z)) continue;
      const danger = this.nearestThreat(team, foes, x, y, z, bestDanger);
      if (danger <= bestDanger) continue;
      best = i;
      bestDanger = danger;
      if (danger === Infinity) break;
    }
    if (best < 0) return null;
    const pos = new Vector3(spots[best], spots[best + 1], spots[best + 2]);
    return { pos, danger: bestDanger };
  }

  /** Is somebody of either side, or a hull, already standing where this body would be? */
  private crowded(
    foes: readonly Combatant[],
    friends: readonly Combatant[],
    x: number,
    y: number,
    z: number,
  ): boolean {
    const c = CONFIG.conquest.spawnArea;
    // Hulls first and on their own, because the lists below hold the ones a
    // side may shoot at and a WRECK is as solid as it was alive.
    for (const hull of this.ctx.hulls()) {
      if (hull.present && within(hull.position, x, y, z, c.hullClear)) return true;
    }
    const taken = (body: Combatant) =>
      !body.armoured && within(body.position, x, y, z, c.bodyClear);
    return foes.some(taken) || friends.some(taken);
  }

  /**
   * How far off the nearest enemy is that either SEES a body standing here or
   * is near enough to be on it in a moment. Infinity when there is none. Stops
   * at the first that is no farther than `beat`, the spot having lost by then.
   */
  private nearestThreat(
    team: Team,
    foes: readonly Combatant[],
    x: number,
    y: number,
    z: number,
    beat: number,
  ): number {
    eyeOver(_spot.copyFromFloats(x, y, z), _eye);
    let nearest = Infinity;
    for (const body of foes) {
      if (!body.armoured) nearest = this.threat(body.eyePos, null, nearest);
      if (nearest <= beat) return nearest;
    }
    // A hull watches only with somebody in it, and its crew's eye is inside
    // its own collider.
    for (const hull of this.ctx.hulls()) {
      if (hull.alive && hull.occupied && hull.team !== team) {
        nearest = this.threat(hull.eyePos, hull, nearest);
        if (nearest <= beat) return nearest;
      }
    }
    return nearest;
  }

  /** `nearest`, or the distance from `eye` to the spot in `_eye` when that is a nearer threat. */
  private threat(eye: Vector3Like, skip: RayHull | null, nearest: number): number {
    const c = CONFIG.conquest.spawnArea;
    const d = Vector3.Distance(eye, _eye);
    if (d > c.sight || d >= nearest) return nearest;
    return d < c.enemyClear || this.ctx.visible(eye, _eye, skip) ? d : nearest;
  }

  /**
   * At the farthest place on the walk to `goal` that can be SEEN from here,
   * so a body put down behind a house looks along its wall to the corner it
   * will turn, and not at the stone between it and the goal. `step` moves a
   * position one cell along that walk, false where it ends.
   */
  private facing(pos: Vector3, goal: Vector3Like, step: (at: Vector3) => boolean): number {
    const { rays } = this.map!;
    eyeOver(pos, _eye);
    _walk.copyFrom(pos);
    let yaw = Math.atan2(goal.x - pos.x, goal.z - pos.z);
    for (let i = 0; i < LOOK_CELLS && step(_walk); i++) {
      if (rays.blocked(_eye, eyeOver(_walk, _look))) break;
      yaw = Math.atan2(_walk.x - pos.x, _walk.z - pos.z);
    }
    return yaw;
  }
}

/** Exchanges the spots at offsets `a` and `b`. */
function swapSpots(spots: Float32Array | number[], a: number, b: number): void {
  for (let k = 0; k < 3; k++) {
    const held = spots[a + k];
    spots[a + k] = spots[b + k];
    spots[b + k] = held;
  }
}

/** Moves `at`, a cell centre, to the next one on the walk down `field`. False where the walk ends. */
function stepDown(nav: NavGrid, field: FlowField, at: Vector3): boolean {
  nav.steer(field, at, _out);
  // From one cell centre the way is always to a neighbour's, so rounding each
  // axis of the heading says which neighbour.
  const stepX = Math.round(_out.x);
  const stepZ = Math.round(_out.z);
  if (stepX === 0 && stepZ === 0) return false;
  const x = at.x + stepX * CONFIG.nav.cellSize;
  const z = at.z + stepZ * CONFIG.nav.cellSize;
  const s = nav.surfaceAt(x, at.y, z);
  if (s < 0) return false;
  at.copyFromFloats(x, nav.heightOf(s), z);
  return true;
}

/** A standing body's eye over its feet at `feet`, written into `out`. */
function eyeOver(feet: Vector3Like, out: Vector3): Vector3 {
  return out.copyFromFloats(feet.x, feet.y + CONFIG.camera.eyeHeight, feet.z);
}

function within(at: Vector3Like, x: number, y: number, z: number, dist: number): boolean {
  const dx = at.x - x;
  const dy = at.y - y;
  const dz = at.z - z;
  return dx * dx + dy * dy + dz * dz < dist * dist;
}

/** May a body be put down at `at`, a cell centre: in no ring, dry, and clear of every collider. */
function usable(map: GameMap, at: Vector3Like): boolean {
  return (
    !insideRing(map, at) &&
    !inWater(map, at) &&
    !map.obstacles.resolve(at.x, at.y, at.z, CONFIG.player.radius, _out)
  );
}

/** Inside ANY flag's ring: a body appears beside a flag and walks onto it. */
function insideRing(map: GameMap, at: Vector3Like): boolean {
  return map.controlPoints.some(
    (p) => Math.hypot(p.pos.x - at.x, p.pos.z - at.z) <= p.radius + CONFIG.nav.cellSize,
  );
}

/** Feet under a water rect's surface. A deck or a bank over one is dry. */
function inWater(map: GameMap, at: Vector3Like): boolean {
  return map.water.some(
    (w) =>
      Math.abs(at.x - w.x) <= w.width / 2 &&
      Math.abs(at.z - w.z) <= w.depth / 2 &&
      at.y < (w.y ?? CONFIG.water.surfaceY),
  );
}
