/**
 * kit/core.ts — Shared foundation for the parametric structure builders:
 * the Structure/BoxSpec/BuildParams/LocalLight types, the village palette,
 * and the Build accumulator every builder uses.
 *
 * Contract (applies to every builder in this directory):
 * - Builders assemble geometry AT THE ORIGIN, UNROTATED and return parallel
 *   local-space lists (meshes / colliders / lights). MapBuilder merges the
 *   meshes per colour and then transforms all three into place — building at
 *   identity is what makes MergeMeshes safe (same trick as
 *   RifleModel.buildRifle).
 * - A builder may take a BuildCtx to read where it is about to end up (the
 *   road bends onto the ground under it, a wall steps down it via
 *   `groundRun`). That is a licence to SAMPLE the world, not to build in it:
 *   the geometry returned is still origin-local, because MapBuilder still
 *   rotates and translates it. Declaring one owes an entry in BuildingKit's
 *   CONFORMS_TO_TERRAIN.
 * - Geometry here is a PART (`world/parts.ts`), not a mesh: a
 *   `GeometryBuffer` built by `src/geometry/` with a name, a local transform
 *   and a material, and no Babylon object under it. `MapBuilder` merges parts
 *   as parts, and they become records in one place (`worldRecords`), our
 *   renderer taking their arrays on the way past — no mesh. Anything
 *   new here builds through `src/geometry/` (`createBox`, `createCylinder`,
 *   `computeNormals`, a `GeometryBuffer` of finished vertices) — never through
 *   Babylon's `MeshBuilder` or `VertexData`, whose output is not a part and
 *   whose arithmetic `scripts/geometry-check.mjs` is the only proof ours
 *   matches.
 * - Builders NEVER make a collider — the visual/collider split is
 *   MapBuilder's job (`collider()`, a `WorldBox` and no mesh); builders only
 *   declare where collider boxes go, and what kind: `BoxSpec.porous` is the one property of
 *   a collider a builder decides, because only the builder knows its box is
 *   standing in for a shape that is mostly gaps.
 * - Collider top faces must stay within CONFIG.nav.stepHeight of adjacent
 *   ground or the nav flood fill never reaches them. Ramp colliders need
 *   rotX, not just the visual.
 * - A rail at the edge of a walkable surface is `guard()`, never a bare `box()`
 *   and never a `wall()` on the edge itself. It has to be solid (a rail you
 *   walk through is a fall) AND it has to stand off the surface (a rail on it
 *   costs the nav grid a cell). That method owns the argument; the watchtower,
 *   the bridge and the barn were each written the wrong way first.
 * - An APPLIED member — a post, a girt, a brace, a batten — is bedded on the
 *   wall's FACE and never centred in it. A 0.3 m post at `x = ±w / 2` stands
 *   inside a 0.4 m wall, the boarding closes over it, and the elevation is
 *   drawn as one flat colour with a door in it. `buildBarn` owns the worked
 *   version, and its header says what that cost.
 * - A builder is `(mats, params?, ctx?)` and is handed NO scene
 *   (`BABYLON_EXIT.md` X6.1d): the material factory is the one object it
 *   builds against, and the pictures a carriageway wears (`groundMaterial`)
 *   are cached under it (`world/textures.ts`), one cache a session as the
 *   scene's was.
 * - No Hollowmere special-casing; register new builders in
 *   BuildingKit.ts's BUILDERS.
 */
import type { MaterialKey } from "../../shaders/MaterialKey";
import { CONFIG } from "../../config";
import type {
  CelMaterialFactory,
  TranslucencySpec,
} from "../../shaders/CelShader";
import type { AmbienceId } from "../../core/Sfx";
import type { LightSpec } from "../environment";
import { computeNormals, GeometryBuffer } from "../../geometry/buffer";
import { createBox, createCylinder } from "../../geometry/primitives";
import { Matrix, Quaternion, Vector3 } from "../../math";
import { flamePart } from "../flame";
import { Part } from "../parts";
import { layFern } from "../props/fern";
import { newSheet, sheetData } from "../props/geometry";
import { mulberry32 } from "../rng";
import { ROAD_RIM, type TerrainField } from "../TerrainField";
import type { RoadFootprint, RoadSurface } from "../roads";
import type { RoadJoin, RoadStrip } from "../roadPaths";
import {
  COBBLE_TEX_SCALE,
  ROAD_PATTERNS,
  getCobblestoneBumpTexture,
  getCobblestoneTexture,
  getRoadBumpTexture,
  getRoadTexture,
} from "../textures";

/**
 * A collider box in the structure's local space. `rotX` exists for ramps —
 * an inclined collider is what lets the player's ground probe walk up one.
 */
export interface BoxSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  rotX?: number;
  rotY?: number;
  /**
   * A box that stops a BODY but not a ROUND: rounds, sightlines, grenades and
   * blast fragments pass straight through it. Movement, the nav graph, the
   * obstacle field and the ground probe are unchanged — a porous box is as
   * solid to walk into and to stand on as any other.
   *
   * This exists for open-frame geometry, whose collider is honest about the
   * silhouette and a lie about the surface. A fence run is the case it was
   * added for: one box the length of the run, 1.4 m of it, standing in for two
   * 0.12 m rails and a post every 2.5 m. To a body that box is the fence; to a
   * bullet it is a wall across ground that is nine parts air, and the shot
   * stopping in mid-air between two rails is the bug this answers.
   *
   * The cost is the other half of the same approximation and is deliberate: a
   * round aimed at a post passes through it too. The alternative is a collider
   * per post and per rail — some 160 more boxes on Hollowmere against the 824
   * it has, on every ray in the game — to catch hits on 0.18 m of timber at a
   * distance where a fitted sight's own reticle covers it.
   *
   * Porous is also not COVER: `CoverMap` skips these boxes entirely, or bots
   * would take cover behind something that stops nothing.
   *
   * What catches the rounds instead is `strut`: the timber is declared as its
   * own ray geometry, so a shot that hits a post stops on the post and one
   * aimed between the rails goes through. The pair is the whole design — the
   * coarse box owns the BODY, the struts own the ROUND — and a porous box
   * without struts is a fence rounds pass through entirely.
   */
  porous?: true;

  /**
   * Stops a round and a sightline, and is not a body at all: no
   * `checkCollisions`, not a body to `RayWorld.castBody`, and — the part with teeth —
   * **no `WorldBox`**, so the nav grid, the cover bake, the obstacle field and
   * the AO bake never see it. Declared by `Build.strut`, which is where the
   * reasoning lives.
   *
   * The exemption from navigation is what makes it safe to describe geometry
   * this fine. `NavGrid` samples one column per 1.5 m cell, so a 0.1 m rail is
   * a shape it can only get wrong: it invents a standable surface at rail
   * height that the flood fill can never reach, and can silently overflow
   * `MAX_SURFACES` where it lands. A strut is only ever ray geometry, and the
   * coarse box beside it is what navigation reads.
   */
  rayOnly?: true;

  /**
   * A `porous` box that can stop being one: the collider half of a BREAKABLE
   * pane. Declared by `Build.pane({ breakable: true })` and by nothing else.
   *
   * Intact, it is exactly `porous` — a body walks into it, a round goes
   * through — which is why `RayWorld`'s two queries, `castBody` and
   * `castRound`, need no new term for glass at all. Broken, `RayWorld.remove`
   * clears its box and it leaves both. That is the whole of the mechanism;
   * the flag exists so the things that must NOT see a pane can name it.
   *
   * Three of them: `CoverMap` (bots would take cover behind a window),
   * `vertexShading` (glass casts no ambient shadow), and the collision bake,
   * which carries the flag to the server so both sides can break the same pane.
   *
   * A pane is the ONE mutable thing in the world layer, and monotonically so —
   * it only ever goes from blocking to not-blocking within a round, so the nav
   * graph only ever gains links and no cached route can become invalid, only
   * stale. See `MapBuilder.panes` and `systems/GlassSystem.ts`.
   */
  glass?: true;

  /**
   * Its top is walked and swept, so on a map with snow what is drawn on it is mostly bare
   * (`world/snowMark.ts`). Read by the shading bake and nothing else: no ray, no sweep, no bake
   * of the colliders.
   */
  trodden?: true;
}

/**
 * A pane of glass: a sheet in a wall, drawn see-through.
 *
 * Declared by `Build.pane`, which is the only place one is made. Same six
 * numbers a `BoxSpec` carries, because a pane IS a thin box — what makes it a
 * pane is the material, and what makes a `breakable` one a pane rather than a
 * box is that `MapBuilder` keeps it addressable through both merge passes so
 * one sheet can be taken out of the world at runtime.
 */
export interface PaneSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  rotY?: number;
  /**
   * A way IN once it is shot out — and the ONLY kind of pane that breaks.
   *
   * **Glass is worth breaking exactly where there is enterable space behind
   * it, and that is a design rule before it is a cost one.** A sheet hung on a
   * solid mass is decoration: the round stops on the concrete either way, so
   * breaking it changes nothing you can play with and takes the elevation's
   * word for what is inside with it — a shopfront that shatters into a blank
   * grey shaft says plainly that the building is a box. A tower's curtain wall
   * hangs 4 cm off one and a punched window is drawn on the same shaft, so
   * neither breaks; an office's upper window band is not even glazed, because
   * glass over a spandrel that already stops a body would buy nothing at all,
   * and a shophouse's sash windows are the same case one floor up. The
   * ground-floor SHOPFRONTS — the two offices' and the eight shophouses' — are
   * the whole of what does break, because behind those there is a room.
   *
   * So the collider comes WITH this flag rather than beside it: a pane with
   * somewhere to get into is by construction the only thing in the way, which
   * is a body's barrier until it goes. Set this and `MapBuilder.paneGroup`
   * spawns the `glass` collider, records the `WorldPane` that gives the sheet
   * its index on the wire, and bakes it for the authority; leave it off and the
   * geometry is drawn and nothing else knows it exists.
   *
   * **That is also what keeps the cost honest.** `MapBuilder.struts`'s header
   * records what loose collider boxes cost: 161 of them put ~17% on every ray
   * in the game — the hitscan, sixteen bots' LOS, the grenade, the death cam.
   * (The ground probe was the worst of them when that was measured and has since
   * stopped being a ray; the ~17% stands for everything that still is one.)
   * Coldharbour draws some six thousand sheets of glass, and six
   * thousand pickable boxes is not a trade, it is a regression. Twenty-four is
   * — and it is twenty-four rather than the forty a terrace of eight
   * shophouses would have cost, because a shophouse cuts its frontage into one
   * bay or two by its own width rather than into three regardless.
   */
  breakable?: true;
}

/**
 * The union of every builder's options. One flat bag rather than per-builder
 * types keeps the layout data terse and the dispatch in `MapBuilder` trivial;
 * builders ignore what they don't use.
 */
export interface BuildParams {
  width?: number;
  depth?: number;
  height?: number;
  length?: number;
  /** Cottage: punch a doorway and hollow the interior. */
  enterable?: boolean;
  litWindows?: boolean;
  ruined?: boolean;
  /** Terrace: which Z face the access ramp runs off. */
  rampSide?: -1 | 1;
  /** Gatehouse: banner colour identifying the owning team. */
  teamColor?: string;
  /** Road: cobblestone street (default), the flat dirt track, or blacktop. */
  surface?: "cobble" | "dirt" | "asphalt";
  /**
   * Road: the carriageway's CENTRELINE, as points in the placement's own frame
   * — which makes it a PATH road rather than a `width` x `length` rectangle,
   * and `length` is then ignored.
   *
   * The corners are drawn as arcs (`radius`), and where a path's end meets
   * another path, or two paths cross, the junction is resolved by the network
   * rather than by the layout: see `world/roadPaths.ts`. Local rather than world
   * coordinates so that moving the placement moves the road, as it moves
   * everything else.
   */
  path?: readonly (readonly [number, number])[];
  /**
   * Road with a `path`: the LARGEST radius a bend may be drawn at. Absent is
   * "as round as the legs allow", each corner taking up to half of both legs
   * beside it — the right answer for a road traced through the ground's own
   * lie, and why a layout seldom states one.
   */
  radius?: number;
  /**
   * How many WALKED levels a city building has, ground floor included — so 3
   * is a ground floor and two storeys over it, reached by two flights.
   *
   * Not `height`, which every other builder means as "how tall", because in
   * here the two are not the same question: a storey's height is fixed by what
   * a stair at `MAX_WALKABLE_GRADE` can climb inside the footprint, and the
   * building's height is that times this. Naming the count is what keeps a
   * layout from asking for a storey a flight cannot reach.
   *
   * **Every level costs a `NavGrid` surface slot in the whole footprint**, so a
   * map full of these owes `MapLayout.surfaces`; see that field.
   */
  floors?: number;
  /**
   * A body colour, for the pieces in the kit that come in more than one: a
   * parked car's paint, and a shophouse's blind. Deliberately not `teamColor`,
   * which is already spoken for and means "whose gatehouse is this" — a field
   * that answers two questions is a field that will be read for the wrong one.
   *
   * Both readers mean the same thing by it — "the one part of this that is not
   * the city's grey" — which is what keeps it one field rather than two.
   */
  tint?: string;
  /**
   * Boardwalk: which long edges carry a guard rail.
   *
   * Deliberately not `rampSide`, which is already spoken for and means "which Z
   * face" — reusing it would be a name lying about what it selects. A walk
   * between two huts wants no rail (you step off it anywhere, and a rail would
   * make a corridor of it); a walk along a channel wants one on the wet side.
   */
  railSide?: "both" | "none" | "-x" | "+x";
  /**
   * Street light: carry a real `LocalLight` as well as the lens, and NOT
   * whether the lamp is on — every lamp on a map is on together, so the lens
   * is unconditional and this is only whether the shader can afford to prove
   * it.
   *
   * The two are different questions because they cost different things. A lens
   * is `Build.glow` — an emissive box that takes the glow's bloom and
   * unlit draws' per-pixel fog fade for free and spends NO light slot. A light
   * is one of sixteen, uploaded nearest-first, and a street full of them
   * evicts the interior fixtures a lit building is legible by. So a map lights
   * the few columns whose pool of light is somewhere a player stands, and lets
   * the rest be lamps you can see rather than lamps that light you.
   *
   * This is the same split `litWindows` already makes across a terrace, for
   * the same reason and out of the same budget.
   */
  lit?: boolean;
  /**
   * Shophouse: the frontage sign's colour, and what makes its face emissive.
   *
   * The bracket sign is drawn either way — it is geometry the builder has
   * always emitted, in the blind's own colour. Naming a colour here is what
   * turns its FACE into a `Build.glow`, which is why this is a colour rather
   * than a flag: an unlit sign is a board and a lit one is a board with a
   * lamp behind it, and the only thing that differs is what colour is coming
   * off the front of it.
   *
   * No light comes with it, deliberately — see `lit` on the budget, and note a
   * `flicker` is only visible on a light, so `LightSpec`'s anticipated
   * "neon ~.9" stays unused until something can afford a slot for it.
   */
  sign?: string;
  /**
   * Torii: a gate GIVEN rather than built by the shrine — one of the close-set
   * run up an Inari approach. It wears the Inari collar under its lintel,
   * carries its donor's inscription down the back of both posts, and has no
   * plaque and no rope, which belong to the gate that marks the precinct.
   */
  votive?: boolean;
}

/**
 * Where a placement is about to be put, for the builders whose shape depends on
 * it. Only the ground-hugging ones take it — everything else is the same object
 * wherever it stands, and declaring the parameter is the opt-in.
 */
export interface BuildCtx {
  terrain: TerrainField;
  x: number;
  /** The world Y MapBuilder will translate by: the authored offset plus floor. */
  y: number;
  /**
   * The floor under the origin, which `y` is measured up from — so `y - floor`
   * is the placement's authored lift. A lifted placement is standing on
   * something MapBuilder does not know about (a terrace, a deck), and the
   * ground under it is not what it is standing on.
   */
  floor: number;
  z: number;
  rotY: number;
  /**
   * A PATH road's share of the road network (`world/roadPaths.ts`): the strip
   * of carriageway it draws between the junctions that cut it, and the
   * junctions it is the one to draw. Only a road with a `path` is handed one —
   * a junction belongs to the whole network, and this is how one placement is
   * told which part of it is its own to build.
   */
  road?: { strip?: RoadStrip; joins: readonly RoadJoin[] };
  /**
   * The whole network's footprint, rectangles and paths together — handed to
   * EVERY road, because where a kerb may stand is a question about every
   * other carriageway: a kerb runs only where one side of it is paved and the
   * other is not (see `layKerbs` in `kit/terrain.ts`).
   */
  roads?: RoadFootprint;
}

/**
 * Which house in the street this is, as a number: the placement's position and
 * size hashed together, so two neighbours of one size still come out different
 * and a rebuild of the same layout always comes out the same.
 *
 * The position is what makes the builder a function of WHERE it stands, and
 * that is what puts every builder that calls it in `CONFORMS_TO_TERRAIN` —
 * without it the map editor (while there was one) would translate a dragged
 * house and leave it wearing the door of the spot it left. Absent (a caller with no placement), the size
 * alone decides.
 */
export function streetSeed(w: number, d: number, h: number, ctx?: BuildCtx): number {
  let x =
    Math.imul(Math.round((ctx?.x ?? 0) * 10), 73856093) ^
    Math.imul(Math.round((ctx?.z ?? 0) * 10), 19349663) ^
    Math.imul(Math.round(w * 100 + d * 37 + h * 1000), 83492791);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

/** One stretch of a run whose ground line is level, in local X. */
export interface RunSpan {
  x0: number;
  x1: number;
  /** Local height of the ground line this stretch stands its full height on. */
  ground: number;
  /** Local height its footing goes down to: at or under the lowest drawn floor. */
  base: number;
}

/** A pier or post position along a run, and the spans either side of it. */
export interface RunJoint {
  x: number;
  /** The HIGHER ground line of the spans it stands between. */
  ground: number;
  /** The LOWER footing of the spans it stands between. */
  base: number;
}

export interface GroundRun {
  spans: RunSpan[];
  /** Evenly spaced from end to end, both ends included. */
  joints: RunJoint[];
}

/** The tallest step between two neighbouring spans a run will draw. */
const RUN_MAX_STEP = 0.4;
/** The shortest span a run will cut to get a step under `RUN_MAX_STEP`. */
const RUN_MIN_SPAN = 1.2;
/** Ground lines closer than this are one span. */
const RUN_LEVEL_EPS = 0.08;
/** How far a footing goes under the lowest floor it was sampled over. */
const RUN_BURY = 0.12;
/** A floor dipping less than this under the ground line needs no footing. */
const RUN_SNAP = 0.02;

/**
 * A linear run — a wall, a fence — cut into level spans that follow the ground
 * under it, for the builders whose footprint is long enough to cross a slope.
 *
 * **Why this exists.** `MapBuilder` samples the floor ONCE, at a placement's
 * centre, and a 30 m run on a hillside is buried at its uphill end and standing
 * in the air at the other: measured before this, 129 of Cinderhaven's 163
 * field walls showed daylight under them and 22 stood more than a metre clear.
 *
 * **The run STEPS rather than rakes, and that is the collider deciding.** A
 * `BoxSpec` pitches about local X and a run lies along local X, so a raked
 * wall would need a new rotation axis in `RayWorld`, `NavGrid` and the
 * collision bake. A span is an ordinary upright box that stands its full
 * height on its own ground line, so what a round, a body, the nav graph and
 * the cover bake see is the drawing exactly, and cover heights keep their
 * meaning along the whole run. Each span's footing goes down under the lowest
 * DRAWN floor beneath it (`surfaceAt`), which is what closes the gap; its top
 * follows the gameplay field (`heightAt`), which is what the placement's own
 * origin is sampled from.
 *
 * **`between` says where a step may fall.** A masonry wall may step anywhere —
 * a stepped coping is how one is built on a slope — so its joints stay at the
 * authored pitch and the spans are subdivided under them. A fence's rails must
 * end on posts, so its steps may only fall at joints and the JOINTS are added
 * instead, down to `RUN_MIN_SPAN`.
 *
 * **Level runs cost nothing, bit for bit.** With no ctx, a flat map, a lifted
 * placement (see `BuildCtx.floor`), or ground that never leaves
 * `RUN_LEVEL_EPS`, this is one span from end to end at ground 0 and footing 0
 * and the joints at the authored pitch — the geometry every one of these
 * builders emitted before it existed.
 *
 * `depth` is the widest thing standing across the run (a pier, not the wall)
 * and `pad` how far one reaches past its joint, so the footing is sampled under
 * everything it has to hold up. Everything is local and origin-relative, as
 * the kit's contract requires.
 */
export function groundRun(
  ctx: BuildCtx | undefined,
  length: number,
  o: { pitch: number; minGaps?: number; depth: number; pad: number; between: boolean },
): GroundRun {
  let gaps = Math.max(o.minGaps ?? 1, Math.round(length / o.pitch));
  const half = length / 2;
  const jointsOf = (spans: RunSpan[]): RunJoint[] => {
    const joints: RunJoint[] = [];
    for (let i = 0; i <= gaps; i++) {
      const x = -half + (i / gaps) * length;
      let ground = -Infinity;
      let base = Infinity;
      for (const s of spans) {
        if (x < s.x0 - 1e-6 || x > s.x1 + 1e-6) continue;
        ground = Math.max(ground, s.ground);
        base = Math.min(base, s.base);
      }
      joints.push({ x, ground, base });
    }
    return joints;
  };
  const level = (): GroundRun => {
    const spans = [{ x0: -half, x1: half, ground: 0, base: 0 }];
    return { spans, joints: jointsOf(spans) };
  };
  if (!ctx || ctx.terrain.flat || Math.abs(ctx.y - ctx.floor) > 1e-6) {
    return level();
  }

  const { terrain } = ctx;
  const cos = Math.cos(ctx.rotY);
  const sin = Math.sin(ctx.rotY);
  // MapBuilder's own rotation: local +X lands on (cos, -sin), local +Z on (sin, cos).
  const wx = (lx: number, lz: number) => ctx.x + lx * cos + lz * sin;
  const wz = (lx: number, lz: number) => ctx.z - lx * sin + lz * cos;
  const ground = (lx: number) => terrain.heightAt(wx(lx, 0), wz(lx, 0)) - ctx.y;

  // Refine until neighbouring cells step no more than RUN_MAX_STEP, or until
  // the next cut would make a span shorter than RUN_MIN_SPAN.
  let sub = 1;
  let heights: number[] = [];
  for (;;) {
    const cells = gaps * sub;
    const cell = length / cells;
    heights = [];
    for (let i = 0; i < cells; i++) heights.push(ground(-half + (i + 0.5) * cell));
    let worst = 0;
    for (let i = 1; i < cells; i++) {
      worst = Math.max(worst, Math.abs(heights[i] - heights[i - 1]));
    }
    const next = o.between ? length / (gaps * (sub + 1)) : length / ((gaps + 1) * sub);
    if (worst <= RUN_MAX_STEP || next < RUN_MIN_SPAN) break;
    if (o.between) sub++;
    else gaps++;
  }

  // Greedy merge: a span runs on while its cells stay inside RUN_LEVEL_EPS.
  const cells = heights.length;
  const cell = length / cells;
  const spans: RunSpan[] = [];
  for (let i = 0; i < cells; ) {
    let lo = heights[i];
    let hi = heights[i];
    let j = i + 1;
    while (j < cells) {
      const nlo = Math.min(lo, heights[j]);
      const nhi = Math.max(hi, heights[j]);
      if (nhi - nlo > RUN_LEVEL_EPS) break;
      lo = nlo;
      hi = nhi;
      j++;
    }
    const x0 = i === 0 ? -half : -half + i * cell;
    const x1 = j === cells ? half : -half + j * cell;
    spans.push({ x0, x1, ground: ground((x0 + x1) / 2), base: 0 });
    i = j;
  }

  // Footings: the lowest drawn floor under each span and whatever stands at
  // its ends, on both faces and the centreline.
  const step = Math.min(0.5, (terrain.field?.cell ?? 1) / 2);
  for (const s of spans) {
    const a = s.x0 - o.pad;
    const b = s.x1 + o.pad;
    const n = Math.max(1, Math.ceil((b - a) / step));
    let floor = Infinity;
    for (let i = 0; i <= n; i++) {
      const lx = a + ((b - a) * i) / n;
      for (const lz of [-o.depth / 2, 0, o.depth / 2]) {
        floor = Math.min(floor, terrain.surfaceAt(wx(lx, lz), wz(lx, lz)) - ctx.y);
      }
    }
    s.base = s.ground - floor <= RUN_SNAP ? s.ground : floor - RUN_BURY;
  }
  return { spans, joints: jointsOf(spans) };
}

/** A fixture light in the structure's local space. */
export interface LocalLight extends Omit<LightSpec, "offset"> {
  x: number;
  y: number;
  z: number;
}

/**
 * A place inside the structure that makes a noise on its own, in local space.
 *
 * `LocalLight`'s exact twin, one field shorter: a light states its colour and
 * reach because those are art, and a sound states only WHICH sound because
 * what it costs and how far it carries are the audio layer's
 * (`CONFIG.audio.ambience`). Rotated and offset into the world by
 * `MapBuilder` beside the lights, and read by nothing else — the collision
 * bake has never heard of it, because the server has no ears.
 */
export interface LocalSound {
  kind: AmbienceId;
  x: number;
  y: number;
  z: number;
}

/** What every builder returns. */
export interface Structure {
  meshes: Part[];
  colliders: BoxSpec[];
  lights: LocalLight[];
  sounds: LocalSound[];
  /**
   * Glazing, kept apart from `meshes` for the whole of its life.
   *
   * Two reasons, and the first covers every sheet: glass is the world's one
   * alpha-blended material and the one visual with no ink, so it merges on its
   * own path (`MapBuilder.paneGroup`, then `PaneBlocks`) rather than through
   * `mergeByMaterial` and `BlockMerge`, which would ink it and cast it. The
   * second covers the handful that are `breakable`: a pane that can be taken
   * out has to stay addressable through both of those merges, and `meshes` is
   * the list that gets merged into oblivion.
   *
   * `panes` is the parallel spec list `MapBuilder` reads world rects and vertex
   * ranges off. The two are index-for-index, exactly as `meshes`/`colliders`
   * are not.
   */
  paneMeshes: Part[];
  panes: PaneSpec[];
  /**
   * The parts among `meshes` built from finished vertices (`surface`,
   * `groundSurface`) rather than as one primitive — a batch of a thousand
   * rubble stones, a contoured road — so that their BOUNDS are not their
   * shape. What reads a part's bounds as the part itself (the grass mask's
   * refusal, through `GameMap.partBoxes`) skips these, or one burnt
   * cottage's stones would bald the whole square they stand in.
   */
  freeform: Set<Part>;
  /**
   * Ground the SCATTER may not be sown on, over and above the colliders, and
   * solid to nothing: for a structure of several small boxes that is one thing
   * to walk round. Without it a fern grows between the pieces — and a region is
   * one seeded stream, so a collider cut closer to what is drawn lets one prop
   * land where it was refused and moves every prop sown after it.
   */
  claim?: BoxSpec;
}

/**
 * A carriageway's triangles that are within its rim, or the ones that are not, on
 * vertices of their own; null where there are none. The two meet on the same
 * points, so there is no seam to see through.
 */
function rimPart(data: GeometryBuffer, rim: boolean): GeometryBuffer | null {
  const { positions, normals, uvs, indices } = data;
  const from = new Map<number, number>();
  const out = { positions: [] as number[], normals: [] as number[], uvs: [] as number[], indices: [] as number[] };
  for (let i = 0; i < indices.length; i += 3) {
    let near = false;
    for (let k = 0; k < 3; k++) near ||= uvs![indices[i + k] * 2] < ROAD_RIM - 1e-3;
    if (near !== rim) continue;
    for (let k = 0; k < 3; k++) {
      const v = indices[i + k];
      let at = from.get(v);
      if (at === undefined) {
        at = out.positions.length / 3;
        from.set(v, at);
        out.positions.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
        out.normals.push(normals![v * 3], normals![v * 3 + 1], normals![v * 3 + 2]);
        out.uvs.push(uvs![v * 2], uvs![v * 2 + 1]);
      }
      out.indices.push(at);
    }
  }
  return out.indices.length === 0 ? null : new GeometryBuffer(out);
}

// --- village palette -------------------------------------------------------
// Art constants, deliberately not in CONFIG: these are material choices, not
// gameplay tunables.

export const TIMBER = "#453b31";
export const PLASTER = "#6b6459";
export const STONE = "#5a5f5c";
export const DARK_STONE = "#3d423f";
export const SLATE = "#33383a";
export const THATCH = "#5c5340";
/**
 * Straw and hay that are still straw and hay: a cart's load, the litter in its
 * bed. `THATCH` is the same stalk after years on a roof, and a load in that
 * colour read as a cart full of earth.
 */
export const STRAW = "#74673f";
export const IRON = "#2f3338";
export const PLANK = "#4a4034";
export const DIRT = "#4a4438";
/** Fired clay: chimney stacks, the forge, the charcoal kiln. */
export const BRICK = "#5b4038";
/** Lichened field stone — the dry walls and roadside shrines. */
export const MOSS_STONE = "#4f574c";
/**
 * A cobbled street's kerb course: dressed stone, a step paler than the
 * palest sett (`SETTS` in `world/textures.ts`) so the edge reads as a line
 * the street was laid up to rather than as one more row of it. Two tones,
 * because a course re-set a stone at a time is never one colour.
 */
export const KERB = "#5f5a51";
export const KERB_WORN = "#57534a";
/** One the damp has got into: greener and no darker, or it reads as a stone that is missing. */
export const KERB_MOSSED = "#555a49";

export const FLAME = "#ffbe63";
/** Forge/kiln mouth — hotter and redder than a lantern's FLAME. */
export const EMBER = "#ff7a2a";

// --- the tropical end of the same palette ----------------------------------
// A second climate rather than a second map's private colours: the kit stays
// map-agnostic, so anything built out of these is available to Hollowmere too.
// They are deliberately drawn from the same muted, desaturated family as the
// village above — a jungle read comes from CREEPER against STUCCO, not from
// saturation, which the cel shader's flat bands would post-erise.

/** Lime-washed stucco gone green-grey under a wet canopy. */
export const STUCCO = "#7f8474";
/** Oiled tropical hardwood: posts, shutters, balustrades, louvres. */
export const TEAK = "#4a3a2c";
/**
 * Sheet copper left out for a century — the roof of anything colonial.
 *
 * Deliberately dark for a green: this is the largest single area of colour any
 * building here puts on screen, and the sky term lifts an up-facing surface
 * hard. A tone picked to look right in isolation came back mint.
 */
export const VERDIGRIS = "#3f6055";
/** Creeper, vine and moss: what the forest has already taken back. */
export const CREEPER = "#41552f";
/**
 * The strangler fig: the scatter's jungle hardwood (`props/palette.ts`'s
 * `JUNGLE_BARK`), restated rather than imported for the reason that file
 * restates `CREEPER` — the kit and the scatter each own their palette — and
 * restated EXACTLY, so the tree that took a building is the same tree as the
 * forest standing round it. The jungle ruin
 * and the temple both grow one.
 */
export const FIG_BARK = "#5b5443";
export const FIG_LEAF = "#2c5230";
export const FIG_LEAF_LIT = "#437a3e";

// --- the built city --------------------------------------------------------
// A third climate, on the same terms as the tropical set above: colours, not a
// map's private palette, so anything made of them is available everywhere. The
// restraint is the same and the reason is stronger here — a downtown is one
// material repeated over acres, so the whole read has to come from VALUE (a
// pale spandrel against a dark reveal) rather than from hue, which the cel
// shader's flat bands would post-erise into stripes.
//
// Everything here is darker than the swatch it is named for, and deliberately.
// The sky term is applied by `n.y` and lands on every up-facing surface at
// once, so a slab picked to look right held in the hand comes back chalk white
// the moment it is a roof. Greyfen's `floorColor` note is the same lesson from
// the ground.

/** Poured concrete: slabs, cores, spandrels, plinths. The city's `PLASTER`. */
export const CONCRETE = "#57564f";
/** Concrete in shadow — reveals, soffits, the inside of a car-park deck. */
export const DARK_CONCRETE = "#3a3936";
/** Blacktop: the roadway, and the flat roofs that are the same stuff. */
export const ASPHALT = "#26272c";
/**
 * Curtain-wall glazing: the TINT, not the pane.
 *
 * This is the colour a round of daylight picks up on its way through the
 * glass, and it is all this hex decides — what the pane actually shows is
 * composited from it and a reflection of the sky by `CelMaterialFactory
 * .getGlass`. So it is dark for the reason a tinted commercial glazing is
 * dark, and NOT because it is standing in for a reflection the way it did
 * while a pane was an opaque box.
 */
export const GLASS = "#2a333b";
/** Anodised mullions, handrails, lamp columns, signal poles. */
export const ALLOY = "#4a4f54";
/** Fired brick on the older, lower stock between the towers. */
export const CITY_BRICK = "#6b463a";
/**
 * Dressed pale stone: what a tower's base storeys are faced in, and the one
 * light value the downtown palette has at street level.
 *
 * It exists because the podium is the only part of a tower anybody stands next
 * to, and a base in `DARK_CONCRETE` under a `CONCRETE` shaft is not a base — it
 * is a hole four metres high across the whole frontage, which is what the first
 * cut of `buildTower`'s podium came out as. Lighter than `RENDER` and cooler,
 * so a stone-faced tower and a rendered terrace are not the same decade; and
 * light enough that a low sun finds it, which is the whole job at an hour when
 * everything above it is in its own shade.
 */
export const ASHLAR = "#726c61";
/** Painted steel: shutters, barriers, plant housings, a parked car's body. */
export const ENAMEL = "#3f4b52";
/** Lane markings and kerb paint — the one thing here allowed to be bright. */
export const ROAD_PAINT = "#9c9887";
/**
 * A vehicle's rear lens: the one saturated hue this palette allows itself, and
 * the only colour a car adds to a map that did not already have it.
 *
 * It is allowed because of how little of it there is — two lenses the size of
 * a hand on each parked car, against a downtown made of grey — and it is dark
 * for the reason everything else here is: the cel bands posterise a bright hue
 * into stripes, and a tail lamp has to read as a lamp rather than as a light.
 * Nothing about it is emissive; see `buildCar` on why no car on this map has
 * its headlights on.
 */
export const LAMP_RED = "#7b2f2c";
/** A lit window or a shopfront at dusk; the city's `FLAME`. */
export const WINDOW_LIGHT = "#ffd79a";
/**
 * A lit ROOM seen from outside it, which is not the colour of the lamp in it.
 *
 * `WINDOW_LIGHT` is what a fixture EMITS and is spent on `Build.light`, where a
 * pale warm white is right because the shader multiplies it into a surface.
 * This is what an emissive PLANE the size of a storey may be, and the whole
 * difference is AREA — which is `LAMP_SODIUM`'s argument one step further on.
 * That note is about a hand-sized lens blooming into a hard white disc; a
 * 2.6 x 3.6 m panel of the same pale hue is the same failure across a whole
 * elevation, and it is what a tower's lit floors came out as first: solid white
 * bars with no window left in them.
 *
 * A room is also genuinely dimmer than the lamp lighting it, so the honest
 * colour and the one that survives the bloom are the same colour.
 *
 * **It is DARK, and the number was arrived at by photographing it.** At (125,
 * 95, 53) a tower's lit floors still came out as a lantern — the glow adds a
 * blurred copy of the emissive over a frame that already has a low sun in it,
 * so a panel this size clips long before its own colour does. At (78, 58, 31)
 * the same panel reads as a warm rectangle with a bloom around it, which is
 * what a lit floor looks like from a street.
 */
export const ROOM_GLOW = "#4e3a1f";
/**
 * A street lamp's lens, and the one emissive on this map that is meant to be
 * seen from the far side of it.
 *
 * **Saturated on purpose, where `WINDOW_LIGHT` is pale.** A lit window is seen
 * against the wall it is cut into and wants to read as warm light on a room; a
 * lamp head is a hand-sized emissive hanging in open sky at the top of a
 * column, and a pale one blooms through the glow into a hard white disc —
 * which is exactly why `buildStreetLight` carried no lens at all until the map
 * moved to an hour that wanted one. Sodium orange survives the bloom as a
 * colour rather than as a hole in the frame, and it holds its hue as
 * the fog takes it into the haze.
 */
export const LAMP_SODIUM = "#ff9a3c";
/**
 * Painted render over masonry: the older mixed-use stock between the towers.
 *
 * Warmer and lighter than `CONCRETE` and greyer than the jungle's `STUCCO`,
 * which is the whole reason it is a colour of its own — a rendered terrace
 * beside a poured-concrete office has to read as a different DECADE, and value
 * is the only axis the cel bands leave to say it with.
 */
export const RENDER = "#6e6a5e";
/**
 * Shop canvas: a blind over a pavement, and the one warm accent the downtown
 * palette allows itself.
 *
 * It is the default for `BuildParams.tint` on a shophouse rather than a fixed
 * colour in the builder, because a terrace of them wants four different blinds
 * — that variation is what stops a row of identical plates reading as one
 * building, and it costs a layout one field per placement.
 */
export const AWNING = "#7c4a3f";

// --- the volcanic coast ----------------------------------------------------
// A fourth climate, added on exactly the terms the tropical and city sets
// above were: these are COLOURS, not one map's private swatch, so anything
// built out of them is available to every map in the tree. What holds them
// together is that a working harbour on a lava island has only three
// materials — the rock it is quarried out of, the timber that arrives by sea
// and is then tarred against the salt, and the iron that rusts the week it
// lands — and the whole set is those three plus what two industries stain
// them with.
//
// Everything here is dark for the reason the city set is: the sky term lands
// on every up-facing surface at once, and a hue picked while looking at the
// swatch comes back a stop and a half lighter as a roof.

/**
 * Basalt: the island's own stone, and the mass of everything built to last —
 * the quay wall, the smelter, a lighthouse's base, every foundation.
 *
 * Blue-grey rather than the village's `STONE`, which is a warm limestone. The
 * two are meant to read as different GEOLOGY at a glance, which is most of
 * what says this town was not carted in from the mainland.
 */
export const BASALT = "#3f444b";
/** The same stone dressed and salt-bleached: copings, quoins, arch voussoirs. */
export const BASALT_PALE = "#5d616a";
/**
 * Pitch over timber: a hull below its boot-topping, a net loft's boards, the
 * tarred side of a shed that faces the weather.
 *
 * Nearly black on purpose. It is the darkest value in the kit, and what it
 * buys is that a pale plank line laid on it reads as a strake from three
 * hundred metres — the one place on this palette where the contrast is the
 * whole silhouette.
 */
export const PITCH = "#2a2723";
/** Canvas: an awning, a tarpaulin over a hull, a net bent to a drying pole. */
export const SAILCLOTH = "#8d886f";
/** Iron gone orange in salt air: hoppers, bands, hoist chains, tramway rails. */
export const RUST = "#6d4130";
/**
 * Sulphur crust: what the works stains everything within two hundred metres,
 * and the one yellow anywhere on this palette.
 *
 * Muted almost to olive, because the cel bands posterise a saturated yellow
 * into stripes and because this is a DEPOSIT rather than a paint — it belongs
 * on the lip of a kiln and the lee side of a spoil heap, not on an elevation.
 */
export const SULPHUR = "#93843c";
/** Cooled clinker: slag heaps, ballast, the smelter's own casting floor. */
export const SLAG = "#302d31";

// --- guard rails -----------------------------------------------------------

/**
 * The standard guard-rail section. One pair of numbers for the whole kit, so a
 * rail running off a ramp onto a deck is one continuous line rather than two
 * that nearly agree.
 */
export const GUARD_HEIGHT = 1.1;
export const GUARD_THICKNESS = 0.16;

/** Which face of a walkable surface a guard stands off. */
export type GuardSide = "+x" | "-x" | "+z" | "-z";

/**
 * Accumulator handed to each builder. Keeps the builders declarative — they
 * describe a shape as a list of boxes and cylinders rather than juggling
 * meshes; each word hands back the `Part` it made, which a builder may still
 * turn, scale or mark before it returns.
 */
export class Build implements Structure {
  meshes: Part[] = [];
  colliders: BoxSpec[] = [];
  lights: LocalLight[] = [];
  sounds: LocalSound[] = [];
  paneMeshes: Part[] = [];
  panes: PaneSpec[] = [];
  freeform = new Set<Part>();
  claim?: BoxSpec;

  constructor(
    private mats: CelMaterialFactory,
    private tag: string,
    /**
     * How far toward the eye everything this builder PAINTS is biased in the
     * depth test, in polygon-offset units (`CelMaterialFactory.get`).
     *
     * Zero for every structure but the ROAD, which is the one thing in the kit
     * that is a sheet lying ON the floor rather than a mass standing on it —
     * see `ROAD_DEPTH_UNITS` in `world/roads.ts` for what a centimetre of lift
     * is worth against the depth buffer's own step at 500 m.
     *
     * **It is on the BUILDER and not on a call**, which is what keeps a
     * structure's own internal ladder intact: the slab and the lane markings
     * laid on it move toward the eye together, so the 2 cm the paint stands
     * proud of its carriageway still decides that pair exactly as it did.
     */
    private depthUnits = 0,
  ) {}

  /** A cel-shaded box. Visual only. */
  box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    rot?: { x?: number; y?: number; z?: number },
  ): Part {
    const m = new Part(
      `${this.tag}-box${this.meshes.length}`,
      createBox({ width: w, height: h, depth: d }),
    );
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot.x ?? 0, rot.y ?? 0, rot.z ?? 0);
    m.material = this.mats.get(color, this.depthUnits);
    this.meshes.push(m);
    return m;
  }

  /**
   * A box the key light comes THROUGH — canvas stretched over a frame. Same
   * geometry as `box`; the difference is entirely the material, which carries
   * the cel shader's translucency band, so the sheet glows where the moon is
   * behind it. Visual only, and worth staying rare: the term reads as
   * transmission precisely because almost nothing else in the village does it.
   */
  translucentBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    trans: TranslucencySpec,
    rot?: { x?: number; y?: number; z?: number },
  ): Part {
    const m = new Part(
      `${this.tag}-sheet${this.meshes.length}`,
      createBox({ width: w, height: h, depth: d }),
    );
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot.x ?? 0, rot.y ?? 0, rot.z ?? 0);
    m.material = this.mats.getTranslucent(color, trans);
    this.meshes.push(m);
    return m;
  }

  /**
   * A box surfaced with a world-mapped carriageway texture. The shader samples
   * by world XZ, so no UV authoring is needed and the pattern keeps a constant
   * real-world size however the box is sized — and tiles seamlessly across
   * separate structures sharing the material. For up-facing surfaces only;
   * walls would streak.
   */
  groundBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    paving: RoadSurface,
  ): Part {
    const m = new Part(
      `${this.tag}-ground${this.meshes.length}`,
      createBox({ width: w, height: h, depth: d }),
    );
    m.position.set(x, y, z);
    m.material = this.groundMaterial(paving);
    this.meshes.push(m);
    return m;
  }

  /**
   * A surface handed in as finished vertices rather than described as a
   * primitive, in a flat palette colour — what `box` is to `groundBox`.
   *
   * Still origin-local: whoever built the vertices did so in the structure's
   * own frame, because MapBuilder rotates and translates the result.
   */
  surface(data: GeometryBuffer, color: string): Part {
    const m = new Part(`${this.tag}-surface${this.meshes.length}`, data);
    m.material = this.mats.get(color, this.depthUnits);
    this.meshes.push(m);
    this.freeform.add(m);
    return m;
  }

  /**
   * The same vertices wearing a carriageway instead of a colour: a road
   * tessellated to follow the ground under it.
   *
   * It exists as its own word rather than as an optional argument on `surface`
   * because the two halves of `buildRoad` have to be unable to disagree — a
   * flat slab and a contoured one merge into one draw call only while they are
   * on the same material, and the way to guarantee that is for both to name a
   * `RoadSurface` and neither to be able to name anything else.
   *
   * It lays TWO surfaces, the rim (`ROAD_RIM`) and the rest: a shader that can
   * discard writes its depth late, so given the whole road it costs the road and
   * the floor under it their early rejection, and only the rim is ever cut.
   */
  groundSurface(data: GeometryBuffer, paving: RoadSurface): void {
    for (const rim of [false, true]) {
      const part = rimPart(data, rim);
      if (!part) continue;
      const m = new Part(`${this.tag}-surface${this.meshes.length}`, part);
      m.material = this.groundMaterial(paving, rim);
      this.meshes.push(m);
      this.freeform.add(m);
    }
  }

  /**
   * What a carriageway is made of: a world-mapped albedo and the height map
   * matching it texel for texel. Shared by `groundBox` and `groundSurface` so a
   * flat road and a contoured one cannot end up on two different materials —
   * they merge into one draw call only while they are on the same one.
   *
   * **The street is the branch and the other two are the rule.** Cobbles are
   * five authored stone tones and the one road surface that is WET — the sheen
   * `CONFIG.graphics.spec.cobble` opts into is the map's own `groundSpec`, and
   * `setGroundSpec` is what tunes it per map. The track and the blacktop are a
   * ladder over the palette colour they have always been, and both are matte:
   * soil is not wet stone, and Coldharbour's sheen is tuned at 24 degrees of
   * sun on the stated premise that it never reaches an avenue. `rim` is the strip
   * beside open ground, which wears the same and can crumble.
   */
  private groundMaterial(paving: RoadSurface, rim = false): MaterialKey {
    const edge = rim ? "-rim" : "";
    if (paving === "cobble") {
      return this.mats.getGroundTextured(
        `cobble${edge}`,
        getCobblestoneTexture(this.mats),
        COBBLE_TEX_SCALE,
        {
          spec: CONFIG.graphics.spec.cobble,
          bump: getCobblestoneBumpTexture(this.mats),
          bumpScale: CONFIG.graphics.cobbleBumpScale,
          depthUnits: this.depthUnits,
          rim: rim ? CONFIG.graphics.roadRim.cobble : undefined,
        },
      );
    }
    // The road's own colour, stated once in the palette above — the texture is
    // a grain over it and never a second opinion about what colour a road is.
    const base = paving === "dirt" ? DIRT : ASPHALT;
    const { metersPerTile, bumpScale } = ROAD_PATTERNS[paving];
    return this.mats.getGroundTextured(
      `road-${paving}${edge}`,
      getRoadTexture(this.mats, paving, base),
      1 / metersPerTile,
      {
        bump: getRoadBumpTexture(this.mats, paving),
        bumpScale,
        depthUnits: this.depthUnits,
        rim: rim ? CONFIG.graphics.roadRim[paving] : undefined,
      },
    );
  }

  /**
   * A visible member that stops a ROUND exactly where it is drawn, and is not
   * a body obstacle: a fence post, a rail. The third of the three box words,
   * and the one to reach for when a structure is mostly air.
   *
   * `box` is drawn and nothing else, `wall` is drawn and stops both a body and
   * a round, and a strut is drawn and stops only the round — because the body
   * is already handled by a `block` covering the whole run, coarsely, the way
   * a fence's one 1.4 m slab stands in for a line of posts. Splitting them is
   * what lets the coarse box be `porous` (a body walks into a fence, a round
   * does not stop on the gaps) while the timber still stops what hits it.
   *
   * A strut costs a collider that is NOT a `WorldBox`: no nav grid, no cover,
   * no obstacle field, no AO. That is deliberate and it is why the coarse box
   * is not optional — the navigation half of a fence is that box's job, and a
   * 0.18 m post is a shape `NavGrid` cannot represent anyway (see `guard`).
   * `MapBuilder` groups a placement's struts into ONE `rayGroups` entry, and
   * that grouping is what made the fidelity affordable while a ray was a pick
   * and each group a merged collider mesh: measured over Hollowmere's fences,
   * 161 loose post/rail boxes cost every ray in the game ~17%, and the same
   * geometry merged per fence cost the ground probe 1.4% and a shot 0.3%.
   * `RayWorld` answers off the boxes now, and no collider is a mesh
   * (`BABYLON_EXIT.md` X5.3e).
   */
  strut(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    rot?: { x?: number; y?: number; z?: number },
  ): Part {
    this.colliders.push({
      w,
      h,
      d,
      x,
      y,
      z,
      rotX: rot?.x,
      rotY: rot?.y,
      rayOnly: true,
    });
    return this.box(w, h, d, x, y, z, color, rot);
  }

  /**
   * A pane of glass — and, where something can get in behind it, the one thing
   * in the world a round can take away.
   *
   * The fourth box word, and the only one whose geometry leaves `meshes`. A
   * pane passes a round like a `porous` `block` and is the only thing in the
   * world drawn SEE-THROUGH (`CelMaterialFactory.getGlass` — a reflection of
   * the sky over the tint of whatever stands behind it). A `breakable` one
   * also keeps an identity through both of `MapBuilder`'s merges, so
   * `GlassFx` can collapse this sheet and no other when something crosses
   * it; the rest are glazing, drawn and nothing more. See `PaneSpec` for which
   * a sheet should be and why the answer is what is BEHIND it.
   *
   * The colour is the caller's because a shopfront and a windscreen are not the
   * same glass, but it is `GLASS` by default for the same reason `surface` has
   * one: the common case should need no thought.
   *
   * **A sheet may RAKE, and only in the drawing.** `rotZ` tilts one out of
   * vertical — a windscreen is the whole reason it exists, and that tilt is
   * what makes a car's cabin a cabin rather than a glass box — and it stops at
   * this mesh, which is why it is an option here and NOT a field on
   * `PaneSpec`. Everything downstream of the spec describes a sheet in a wall
   * with six numbers and a yaw: the collider a breakable pane spawns, the
   * `WorldPane` the wire names it by, and `GlassSystem`'s sweep, which tests a
   * plane it assumes is upright. All three would silently stand a raked sheet
   * back up, so the two are mutually exclusive and the guard is a throw rather
   * than a comment. Glazing may lean; glass that BREAKS is a sheet in a wall.
   *
   * **A sheet may also be `backed`, which is a claim about the WORLD and the
   * one thing here a builder can get wrong invisibly.** It says there is an
   * opaque surface a hand behind this glass, so nothing is ever seen through
   * it — a curtain wall on its shaft, a sash drawn on a solid wall, a
   * clerestory on brick. What it buys is that the sheet is drawn OPAQUE
   * (`CelMaterialFactory.getGlass`), which is one shading of that pixel
   * instead of two and lets the mass behind it be rejected on depth before it
   * is shaded at all; on a map whose elevations are mostly glass that is the
   * largest per-pixel saving there is.
   *
   * **The value is that mass's own palette colour, not a flag**, and that is
   * what makes the drawing exact rather than merely close: the shader folds
   * the blend it is replacing into one expression over the backdrop (see
   * `CEL_GLASS_BACKED` in `CelShader.ts`), so naming the wall reproduces what
   * you would have seen through the glass instead of guessing at it. Pass what
   * the wall behind is actually built from — `b.box(..., CONCRETE)` behind it
   * means `{ backed: CONCRETE }` — and the two move together when a builder
   * repaints.
   *
   * What it costs if the claim is FALSE is a window with a flat sheet where the
   * room should be, and nothing throws, because the geometry is legal either
   * way. So it is opt-in, it is never inferred, and the test is what a ROUND
   * does: if a round stops on something solid within centimetres, the eye stops
   * there too.
   *
   * `backed` and `breakable` are opposites rather than merely exclusive —
   * `PaneSpec.breakable` means enterable space behind, which is the one thing
   * `backed` swears there is not — so claiming both is a contradiction and
   * throws rather than picking one.
   *
   * Like `rotZ` and unlike `breakable`, this stops at the material and is NOT
   * a field on `PaneSpec`: nothing downstream of the spec has heard of it,
   * because a `backed` sheet by construction never becomes a `WorldPane`.
   */
  pane(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    opts?: {
      color?: string;
      rotY?: number;
      rotZ?: number;
      breakable?: true;
      /** The palette colour of the mass behind the sheet. See the header. */
      backed?: string;
    },
  ): Part {
    if (import.meta.env.DEV && opts?.rotZ !== undefined && opts.breakable) {
      throw new Error(
        "pane: a raked sheet cannot be breakable — a PaneSpec carries no " +
          "pitch, so the collider, the wire and GlassSystem would all stand " +
          "it back up. See Build.pane.",
      );
    }
    if (import.meta.env.DEV && opts?.backed && opts.breakable) {
      throw new Error(
        "pane: a sheet cannot be both backed and breakable — `backed` swears " +
          "there is a solid mass behind it and `breakable` swears there is a " +
          "room. See Build.pane.",
      );
    }
    const m = new Part(
      `${this.tag}-pane${this.paneMeshes.length}`,
      createBox({ width: w, height: h, depth: d }),
    );
    m.position.set(x, y, z);
    if (opts?.rotY) m.rotation.y = opts.rotY;
    if (opts?.rotZ) m.rotation.z = opts.rotZ;
    // The one alpha-blended material in the world, and the only builder call
    // that reaches it: a pane is glass because `pane` made it, not because
    // somebody passed the glass colour to `box`.
    m.material = this.mats.getGlass(opts?.color ?? GLASS, CONFIG.graphics.glass, opts?.backed ?? null);
    this.paneMeshes.push(m);
    this.panes.push({ w, h, d, x, y, z, rotY: opts?.rotY, breakable: opts?.breakable });
    return m;
  }

  /** A box that also blocks movement and stops bullets. */
  wall(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
  ): Part {
    this.colliders.push({ w, h, d, x, y, z });
    return this.box(w, h, d, x, y, z, color);
  }

  /** A cel-shaded cylinder. Visual only. */
  cyl(
    height: number,
    dTop: number,
    dBot: number,
    tess: number,
    x: number,
    y: number,
    z: number,
    color: string,
    rot?: { x?: number; y?: number; z?: number },
  ): Part {
    const m = new Part(
      `${this.tag}-cyl${this.meshes.length}`,
      createCylinder({ height, diameterTop: dTop, diameterBottom: dBot, tessellation: tess }),
    );
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot.x ?? 0, rot.y ?? 0, rot.z ?? 0);
    m.material = this.mats.get(color, this.depthUnits);
    this.meshes.push(m);
    return m;
  }

  /**
   * An unlit emissive detail — a flame, a window's glow. Tagged `noInk`
   * because the outline shell would otherwise swallow it.
   *
   * **`overGlass` is owed by any glow hung in front of a `backed` pane**: the
   * sheet is biased toward the eye in the depth test, and past ~100 m that
   * bias is more than the few centimetres the glow stands off it, so an
   * unbiased glow z-fights the glass it was drawn over.
   */
  glow(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    opts?: { overGlass?: true },
  ): Part {
    const m = new Part(
      `${this.tag}-glow${this.meshes.length}`,
      createBox({ width: w, height: h, depth: d }),
    );
    m.position.set(x, y, z);
    m.material = this.mats.getEmissive(color, opts?.overGlass);
    m.metadata = { noInk: true };
    this.meshes.push(m);
    return m;
  }

  /**
   * `glow` for finished vertices: a batch of lenses as one emissive surface
   * (`StoneBatch.flushGlow`) — `surface` is to `box` what this is to `glow`.
   */
  glowSurface(data: GeometryBuffer, color: string, opts?: { overGlass?: true }): Part {
    const m = new Part(`${this.tag}-glows${this.meshes.length}`, data);
    m.material = opts?.overGlass ? this.mats.getEmissive(color, true) : this.mats.getEmissive(color);
    m.metadata = { noInk: true };
    this.meshes.push(m);
    this.freeform.add(m);
    return m;
  }

  /**
   * An open fire, its bed at (x, y, z): animated tongues, a core and embers
   * (`world/flame.ts`). No light and no sound — a fire that throws either says
   * so beside this with `light` and `sound`, at the flame, as the brazier does.
   * Never a shadow caster: it moves.
   */
  flame(radius: number, height: number, x: number, y: number, z: number, embers?: number): Part {
    const m = flamePart(`${this.tag}-flame${this.meshes.length}`, { radius, height, embers }, this.mats);
    m.position.set(x, y, z);
    this.meshes.push(m);
    return m;
  }

  /** A collider with no geometry — invisible blocking, or a walkable surface. */
  block(spec: BoxSpec): void {
    this.colliders.push(spec);
  }

  /**
   * A guard rail along the edge of a walkable surface: solid, and standing
   * OUTBOARD of the surface it guards.
   *
   * This exists because a rail is a third thing the kit had no word for, and
   * every builder that wanted one had to rederive it. `box` is a visual and
   * `wall` is a visual plus a collider — but a rail is thin, and thinness is
   * what `NavGrid` cannot represent. It samples ONE point per 1.5 m cell, so a
   * 0.16 m rail is invisible to it about nine times in ten and, the tenth time,
   * catches a cell centre and does two things: invents a standable surface a
   * rail's height in the air that the flood fill can never reach, and blanks
   * the real floor underneath. Only the first is fixable in the grid — stop
   * `clearBlocked` blanking the cell and `severLinks` isolates it instead, and
   * `severLinks` cannot be relaxed by width because a fence is 0.4 m deep and a
   * dry-stone wall 0.5 m and both must go on severing.
   *
   * So the cell is lost whenever a sample lands in a rail, and the only fix is
   * to not put the rail where the walked surface is sampled. Standing it off
   * the edge is that fix, and having it here rather than in each builder is
   * what stops the next one forgetting: the barn's rails were left visual-only
   * for exactly this reason and you could walk straight off its ramp.
   *
   * **A guard is not a `strut`, and the difference is what is behind it.** A
   * deck rail is a solid surface at the edge of somewhere a body stands: it has
   * to stop a body (a rail you walk through is a fall) and it stops rounds like
   * any other timber, so it is an ordinary collider. A strut is for the case
   * where a COARSER box already owns the body and the fine geometry is only
   * there to catch rounds. Using a strut here would drop the player off the
   * ramp; using a guard for a fence's posts would put its rails in the nav
   * graph, which is the pathology this comment already describes.
   *
   * `edge` is the guarded surface's OUTER face on `side`'s axis, `along` and
   * `length` describe the run on the other horizontal axis, and `surface` is
   * the walked height at the run's centre. A pitched run (`pitch`, positive
   * rising toward +Z) must run along Z, so its `side` is ±x; its section is cut
   * by `cos` so the top face sits `height` above the walked surface at every
   * point rather than `height / cos`, which is what lets a ramp's rail meet a
   * deck's in one line.
   */
  guard(
    side: GuardSide,
    edge: number,
    along: number,
    length: number,
    surface: number,
    opts: { pitch?: number; height?: number; color?: string } = {},
  ): void {
    const spec = guardSpec(side, edge, along, length, surface, opts);
    this.box(spec.w, spec.h, spec.d, spec.x, spec.y, spec.z, opts.color ?? TIMBER, {
      x: spec.rotX,
    });
    this.colliders.push(spec);
  }

  /**
   * One flight of stairs running along Z: the pitched collider slab, and the
   * treads drawn on it.
   *
   * The two mistakes this exists to stop being made a third time are
   * `buildBarn`'s: the pitch is `atan(rise / run)` — the RUN, never the slab's
   * own length, which is `hypot` of the two and gives a flight that lands short
   * of the deck — and the slab is placed by its top face, whose half-thickness
   * is measured VERTICALLY, so the term is `h / 2 / cos`.
   *
   * The treads are visual and sit ON the slab plane rather than replacing it: a
   * real stepped collider would be `steps` boxes, each a wall to
   * `moveWithCollisions`, and the walked surface has to be the smooth plane the
   * nav graph rasterises anyway. `steps` is high enough that the plane never
   * parts company with a tread by more than half a riser.
   *
   * It lives here rather than in the manor that first needed it for `guard`'s
   * reason: `buildStairs` is the second caller, and a flight is exactly the
   * shape whose second copy drifts. Everything below the local ground line is
   * skipped, which is what lets a caller overrun its own foot and bury it.
   *
   * `drawn: false` declares the collider and draws nothing, for a caller that
   * draws its own carpentry over the same plane (`buildStairs`' strings and
   * housed treads). The collider is the same either way.
   */
  flight(opts: {
    x: number;
    w: number;
    /** Where the walked surface arrives, and at what height. */
    topZ: number;
    topY: number;
    /** Horizontal run and total rise. Grade is their ratio, never derived. */
    run: number;
    rise: number;
    /** +1 when the flight climbs toward +Z. */
    dir: 1 | -1;
    steps: number;
    color: string;
    drawn?: boolean;
  }): void {
    const { x, w, topZ, topY, run, rise, dir, steps, color } = opts;
    const drawn = opts.drawn ?? true;
    const grade = rise / run;
    const pitch = Math.atan(grade);
    const footZ = topZ - dir * run;
    const thick = 0.3;
    const surfaceAt = (z: number): number => topY - dir * (topZ - z) * grade;

    const midZ = (topZ + footZ) / 2;
    if (drawn) {
      this.box(
        w,
        thick,
        Math.hypot(run, rise),
        x,
        surfaceAt(midZ) - thick / 2 / Math.cos(pitch),
        midZ,
        color,
        { x: -dir * pitch },
      );
    }
    this.block({
      w,
      h: thick,
      d: Math.hypot(run, rise),
      x,
      y: surfaceAt(midZ) - thick / 2 / Math.cos(pitch),
      z: midZ,
      rotX: -dir * pitch,
    });
    if (!drawn) return;

    const tread = run / steps;
    const riser = rise / steps;
    for (let i = 0; i < steps; i++) {
      const zc = footZ + dir * (i + 0.5) * tread;
      const y = surfaceAt(zc);
      // Nothing below the ground line: the overrun at the foot is buried.
      if (y < 0.12) continue;
      this.box(w - 0.08, 0.1, tread + 0.05, x, y - 0.03, zc, color);
      // The riser a little narrower than the tread it stands under, or the
      // flight's side is two colours on one plane.
      this.box(
        w - 0.12,
        riser + 0.1,
        0.09,
        x,
        y - riser / 2 - 0.02,
        zc - dir * tread * 0.5,
        TEAK,
      );
    }
  }

  light(
    color: string,
    range: number,
    intensity: number,
    flicker: number,
    x: number,
    y: number,
    z: number,
  ): void {
    this.lights.push({ color, range, intensity, flicker, x, y, z });
  }

  /**
   * A sustained sound at a point in the structure — `light`'s twin, and it
   * belongs beside a `glow` for the same reason a `light` does: what is drawn
   * as burning should be heard burning.
   *
   * The position is the SOURCE and not the object. A brazier's fire is the
   * flame over the bowl rather than the bowl, exactly as its light is.
   */
  sound(kind: AmbienceId, x: number, y: number, z: number): void {
    this.sounds.push({ kind, x, y, z });
  }

  /**
   * A wall with a doorway punched through it, as two jambs plus a lintel.
   * Runs along X, centred on the local origin offset.
   */
  doorWall(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    gapWidth: number,
    gapHeight: number,
  ): void {
    const side = (w - gapWidth) / 2;
    if (side > 0.05) {
      const off = gapWidth / 2 + side / 2;
      this.wall(side, h, d, x - off, y, z, color);
      this.wall(side, h, d, x + off, y, z, color);
    }
    const lintel = h - gapHeight;
    if (lintel > 0.05) {
      this.wall(gapWidth, lintel, d, x, y + h / 2 - lintel / 2, z, color);
    }
  }

  /**
   * The triangular panel that closes off the end of a pitched roof: base
   * corners at `±w / 2`, apex `rise` above them, `t` thick through Z, placed
   * by the centre of its base.
   *
   * Vertices rather than a box because the silhouette is the entire point. A
   * box here fills the roof's bounding rectangle, so its top corners stand
   * proud of the slabs it is meant to close by nearly the whole rise, and the
   * roof reads as a solid block with two diagonal strips laid across it rather
   * than as a peak.
   *
   * Wound for Babylon's LEFT-handed default (`scene.useRightHandedSystem` is
   * false), where a front face is clockwise seen from the front — the order
   * you get from working the cross product out on paper is inverted here, and
   * fails silently (see TerrainField's `assertFacesUp`).
   */
  gableEnd(
    w: number,
    rise: number,
    t: number,
    x: number,
    y: number,
    z: number,
    color: string,
  ): Part {
    // Cross-section, counter-clockwise in XY. The +Z face walks it in order,
    // the -Z face walks it reversed, and the quad bridging edge i is
    // front[i], back[i], back[i+1], front[i+1].
    const section = [
      [-w / 2, 0],
      [w / 2, 0],
      [0, rise],
    ];
    const front = section.map((p) => [p[0], p[1], t / 2]);
    const back = section.map((p) => [p[0], p[1], -t / 2]);

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    // Each face carries its own vertices, so ComputeNormals returns true face
    // normals — the same hard edges createBox gives every other piece here.
    const tri = (a: number[], b: number[], c: number[]): void => {
      for (const v of [a, b, c]) {
        positions.push(v[0], v[1], v[2]);
        uvs.push(v[0], v[1]);
        indices.push(indices.length);
      }
    };
    tri(front[0], front[1], front[2]);
    tri(back[0], back[2], back[1]);
    for (let i = 0; i < section.length; i++) {
      const j = (i + 1) % section.length;
      tri(front[i], back[i], back[j]);
      tri(front[i], back[j], front[j]);
    }

    const normals = computeNormals(positions, indices);
    const m = this.surface(new GeometryBuffer({ positions, normals, uvs, indices }), color);
    m.position.set(x, y, z);
    return m;
  }

  /** A gabled roof: two slanted slabs meeting at a ridge. */
  gableRoof(
    w: number,
    d: number,
    rise: number,
    x: number,
    y: number,
    z: number,
    color: string,
    overhang = 0.35,
  ): void {
    const slopeW = w / 2 + overhang;
    const len = Math.sqrt(slopeW * slopeW + rise * rise);
    const pitch = Math.atan2(rise, slopeW);
    for (const s of [-1, 1]) {
      this.box(
        len,
        0.18,
        d + overhang * 2,
        x + (s * slopeW) / 2,
        y + rise / 2,
        z,
        color,
        { z: -s * pitch },
      );
    }
    // The gable ends, so you don't see straight into the roof void. Spanning
    // the slabs rather than the wall (`slopeW`, not `w / 2`) puts the panel's
    // sloped edges on the roof planes themselves: cut to the wall it stops
    // short of the eaves, and the wedge left over is a slit into the void at
    // exactly the corner the panel exists to close.
    for (const s of [-1, 1]) {
      this.gableEnd(slopeW * 2, rise, 0.16, x, y, z + (s * d) / 2, color);
    }
    // Roofs block bullets and sight, but the collider is a flat slab at the
    // eaves rather than two rotated planes — cheaper, and nothing walks up there.
    this.block({ w: w + overhang * 2, h: 0.3, d: d + overhang * 2, x, y, z });
  }
}

/**
 * The collider `Build.guard` declares, without the slab it draws: for a
 * builder that owes a rail the same body and draws its own timber over it (the
 * watchtower's breastwork). One arithmetic for both, so a drawn rail cannot
 * move its collider by a float. The arguments are `guard`'s own.
 */
export function guardSpec(
  side: GuardSide,
  edge: number,
  along: number,
  length: number,
  surface: number,
  opts: { pitch?: number; height?: number } = {},
): BoxSpec {
  const t = GUARD_THICKNESS;
  const height = opts.height ?? GUARD_HEIGHT;
  const pitch = opts.pitch ?? 0;
  const alongZ = side === "+x" || side === "-x";
  if (import.meta.env.DEV && pitch !== 0 && !alongZ) {
    throw new Error(
      `guard: a pitched run turns about X, so it must run along Z (side ±x), not ${side}`,
    );
  }
  // Outboard: half a thickness past the face, so the rail never overlaps the
  // footprint the nav grid samples.
  const off = edge + ((side === "+x" || side === "+z" ? 1 : -1) * t) / 2;
  // Cut perpendicular to the run. A pitched box of section `h` presents
  // `h / cos` vertically, so `height * cos` is what stands `height` up.
  const section = height * Math.cos(pitch);
  // Bottom face on the surface: `surface + section / 2 / cos` — which is
  // `surface + height / 2` however the run is pitched.
  const y = surface + height / 2;
  return alongZ
    ? {
        w: t,
        h: section,
        d: length / Math.cos(pitch),
        x: off,
        y,
        z: along,
        rotX: -pitch,
      }
    : { w: length, h: section, d: t, x: along, y, z: off };
}

// --- the village elevations --------------------------------------------------
//
// Words for laying members on the four faces of a mass — the cottage and the
// townhouse are drawn in them, and the shed. All VISUAL.

/** Which way an elevation faces. Fixes both the axis and the outward sign. */
export type Side = "-z" | "+z" | "-x" | "+x";

/** An opening in an elevation, frame and all, in that face's own (u, y). */
export interface Hole {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
}

/**
 * The glass of a window with nobody behind it. Not a hole and not a pane:
 * the building is a solid mass, so what is behind the frame is plaster, and a
 * real sheet there would buy a reflection probe on every block a townhouse
 * stands in for a window nobody can see through anyway (`PaneSpec`).
 */
export const CASEMENT = "#272c2d";

/**
 * What a street paints its doors and shutters, walked by a seed off the
 * placement's own size. Every one is a colour the kit already has, so a row of
 * them costs palette slots the map has spent anyway.
 */
export const DOOR_PAINTS = [PLANK, TEAK, VERDIGRIS, AWNING] as const;

/**
 * Block letters and figures as strokes on a 3 x 5 grid, x to the right and y
 * up: `[x0, y0, x1, y1]` per stroke. Painted words and cast dates — what a
 * depot's fascia, its bay numbers and its datestone say, and the port letters
 * and number on a fishing boat's bow. Only the characters something spells; a
 * new word adds its letters, and a character with no entry is a space.
 *
 * Every stroke is an axis-aligned bar, so a diagonal is drawn as steps: the
 * `R`'s leg is two.
 */
export const STENCIL: Record<string, readonly (readonly [number, number, number, number])[]> = {
  G: [[0, 4, 3, 5], [0, 0, 1, 5], [0, 0, 3, 1], [2, 0, 3, 2.6], [1.6, 2, 3, 2.8]],
  O: [[0, 4, 3, 5], [0, 0, 3, 1], [0, 0, 1, 5], [2, 0, 3, 5]],
  D: [[0, 0, 1, 5], [0, 4, 2.1, 5], [0, 0, 2.1, 1], [2, 0.6, 3, 4.4]],
  S: [[0, 4, 3, 5], [0, 2, 1, 5], [0, 2, 3, 3], [2, 0, 3, 3], [0, 0, 3, 1]],
  E: [[0, 0, 1, 5], [0, 4, 3, 5], [0, 2, 2.3, 3], [0, 0, 3, 1]],
  P: [[0, 0, 1, 5], [0, 4, 3, 5], [0, 2, 3, 3], [2, 2, 3, 5]],
  T: [[0, 4, 3, 5], [1, 0, 2, 5]],
  F: [[0, 0, 1, 5], [0, 4, 3, 5], [0, 2, 2.3, 3]],
  I: [[1, 0, 2, 5], [0.3, 4, 2.7, 5], [0.3, 0, 2.7, 1]],
  C: [[0, 4, 3, 5], [0, 0, 1, 5], [0, 0, 3, 1]],
  H: [[0, 0, 1, 5], [2, 0, 3, 5], [0, 2, 3, 3]],
  L: [[0, 0, 1, 5], [0, 0, 3, 1]],
  R: [[0, 0, 1, 5], [0, 4, 2.4, 5], [2, 2.6, 3, 4.6], [0, 2, 2.4, 3], [1.6, 1, 2.6, 2.2], [2, 0, 3, 1.4]],
  A: [[0, 0, 1, 5], [2, 0, 3, 5], [0, 4, 3, 5], [0, 2, 3, 3]],
  B: [[0, 0, 1, 5], [0, 4, 2.6, 5], [0, 2, 2.6, 3], [0, 0, 2.6, 1], [2, 0.6, 3, 2.3], [2, 2.7, 3, 4.4]],
  K: [[0, 0, 1, 5], [1, 2, 2, 3], [1.8, 2.8, 3, 5], [1.8, 0, 3, 2.2]],
  N: [[0, 0, 1, 5], [2, 0, 3, 5], [0.8, 2.6, 1.6, 4], [1.4, 1.2, 2.2, 2.7]],
  U: [[0, 0, 1, 5], [2, 0, 3, 5], [0, 0, 3, 1]],
  V: [[0, 2, 1, 5], [2, 2, 3, 5], [0.45, 1, 1.3, 2.4], [1.7, 1, 2.55, 2.4], [1, 0, 2, 1.4]],
  "0": [[0, 4, 3, 5], [0, 0, 3, 1], [0, 0, 1, 5], [2, 0, 3, 5]],
  "1": [[1, 0, 2, 5], [0.2, 3.7, 1, 4.6], [0.3, 0, 2.7, 1]],
  "2": [[0, 4, 3, 5], [2, 2, 3, 5], [0, 2, 3, 3], [0, 0, 1, 3], [0, 0, 3, 1]],
  "3": [[0, 4, 3, 5], [0.7, 2, 3, 3], [0, 0, 3, 1], [2, 0, 3, 5]],
  "4": [[0, 2, 1, 5], [0, 2, 3, 3], [2, 0, 3, 5]],
  "5": [[0, 4, 3, 5], [0, 2, 1, 5], [0, 2, 3, 3], [2, 0, 3, 3], [0, 0, 3, 1]],
  "6": [[0, 4, 3, 5], [0, 0, 1, 5], [0, 2, 3, 3], [2, 0, 3, 3], [0, 0, 3, 1]],
  "7": [[0, 4, 3, 5], [2, 0, 3, 5]],
  "8": [[0, 4, 3, 5], [0, 2, 3, 3], [0, 0, 3, 1], [0, 0, 1, 5], [2, 0, 3, 5]],
  "9": [[0, 4, 3, 5], [0, 2, 3, 3], [0, 0, 3, 1], [0, 2, 1, 5], [2, 0, 3, 5]],
};

/**
 * The two arcs of a pointed arch over a span `S` with a `rise`, as the points
 * along the LEFT one at radius `R + grow` from springing to apex (the right
 * one is its mirror about `u`). Two-centred: each arc is struck from a centre
 * on the springing line `c` past the middle, which is equilateral when the
 * rise is `S * sqrt(3) / 2` and a lancet above that.
 *
 * **A rise under half the span has no two-centred arch**: `c` goes negative,
 * each arc peaks short of the middle and the two meet in a DIP — a cupid's bow
 * where the apex should be, which is what the first cut of the doorway drew.
 * So `c` is clamped at zero, and such a rise is drawn as the semicircle over
 * the span: the caller that wants a flatter head owes a four-centred one.
 */
export function archArc(u: number, ys: number, S: number, rise: number, grow: number, n: number): [number, number][] {
  const c = Math.max(0, (rise * rise - (S * S) / 4) / S);
  const R = c + S / 2 + grow;
  const end = c > 0 ? Math.atan2(rise, -c) : Math.PI / 2;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + ((end - Math.PI) * i) / n;
    pts.push([u + c + R * Math.cos(a), ys + R * Math.sin(a)]);
  }
  return pts;
}

export const outward = (s: Side): number => (s === "+z" || s === "+x" ? 1 : -1);
export const runsAlongX = (s: Side): boolean => s === "-z" || s === "+z";

/**
 * A member laid ON a face: `along` the run, `tall` up it and `thick` through
 * it, with its centre `out` past the face plane at `plane` and `u` along the
 * run. `tilt` leans it in the face's own plane, rising toward +u.
 *
 * The two axes take opposite rotation signs for the same lean — Babylon's
 * `RotationZ` lifts +x and its `RotationX` drops +z — which is the whole
 * reason this is a function rather than a `b.box` at every call.
 */
export function onFace(
  b: Build,
  s: Side,
  plane: number,
  u: number,
  y: number,
  along: number,
  tall: number,
  thick: number,
  out: number,
  color: string,
  tilt = 0,
): void {
  const c = outward(s) * (plane + out);
  if (runsAlongX(s)) b.box(along, tall, thick, u, y, c, color, tilt ? { z: tilt } : undefined);
  else b.box(thick, tall, along, c, y, u, color, tilt ? { x: -tilt } : undefined);
}

/** A box's six faces, as the axis each faces along and which way: +x -x +y -y +z -z. */
const BOX_FACES = [
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [2, 1],
  [2, -1],
] as const;
/** The bit that leaves a stone's UNDERSIDE out, which nothing looks up at. */
export const HIDE_UNDER = 1 << 3;
/** The bit that leaves out the face a stone on side `s` turns to the wall. */
export const hideBack = (s: Side): number => (s === "+x" ? 1 << 1 : s === "-x" ? 1 : s === "+z" ? 1 << 5 : 1 << 4);

/**
 * Stones by the thousand, as ONE surface per colour rather than a part each —
 * and anything else a builder lays by the hundred (the kura's tile joints and
 * roof tiles are the second caller, which is why it lives here).
 * A burnt cottage is some fifteen hundred stones, and as `Build.box` parts
 * that was 1,600 meshes and 39 k vertices a placement for the merge to build
 * and throw away; batched it is 73 parts and 29 k (9 by 7). Here a
 * stone is a box's faces written straight into its colour's arrays, turned
 * exactly as `Build.box` turns a part (Babylon's Z, then X, then Y), and a
 * stone laid on a face may leave out the two faces nobody sees: its back,
 * buried in the core, and its underside.
 *
 * `flush` hands each colour to `Build.surface`, so everything after it —
 * the cores — is emitted after the stones that hide it.
 */
export class StoneBatch {
  private readonly sets = new Map<string, { pos: number[]; nrm: number[]; uv: number[]; idx: number[] }>();
  private readonly q = new Quaternion();
  private readonly m = new Matrix();
  private readonly v = new Vector3();
  private readonly at = new Vector3();
  private readonly one = Vector3.One();

  box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    rot?: { x?: number; y?: number; z?: number },
    hide = 0,
  ): void {
    let set = this.sets.get(color);
    if (!set) this.sets.set(color, (set = { pos: [], nrm: [], uv: [], idx: [] }));
    Quaternion.RotationYawPitchRollToRef(rot?.y ?? 0, rot?.x ?? 0, rot?.z ?? 0, this.q);
    this.at.set(x, y, z);
    Matrix.ComposeToRef(this.one, this.q, this.at, this.m);
    const half = [w / 2, h / 2, d / 2];
    const l = [0, 0, 0];
    const n = [0, 0, 0];
    for (let f = 0; f < 6; f++) {
      if (hide & (1 << f)) continue;
      const [a, sg] = BOX_FACES[f];
      const b1 = (a + 1) % 3;
      const b2 = (a + 2) % 3;
      const base = set.pos.length / 3;
      n[0] = n[1] = n[2] = 0;
      n[a] = sg;
      Vector3.TransformNormalFromFloatsToRef(n[0], n[1], n[2], this.m, this.v);
      const [nx, ny, nz] = [this.v.x, this.v.y, this.v.z];
      for (const [p, r] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        l[a] = sg * half[a];
        l[b1] = p * half[b1];
        l[b2] = r * half[b2];
        Vector3.TransformCoordinatesFromFloatsToRef(l[0], l[1], l[2], this.m, this.v);
        set.pos.push(this.v.x, this.v.y, this.v.z);
        set.nrm.push(nx, ny, nz);
        set.uv.push((p + 1) / 2, (r + 1) / 2);
      }
      // Walked (-,-) (+,-) (+,+) round (b1, b2), the first triangle's cross
      // product is +a; a front face's must point INTO the solid
      // (`convexSolid`'s rule), so a face looking along +a is wound back.
      if (sg > 0) set.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      else set.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  /** `onFace`, into the batch — with a turn about the vertical, and faces to leave out. */
  onFace(
    s: Side,
    plane: number,
    u: number,
    y: number,
    along: number,
    tall: number,
    thick: number,
    out: number,
    color: string,
    tilt = 0,
    yaw = 0,
    hide = 0,
  ): void {
    const c = outward(s) * (plane + out);
    if (runsAlongX(s)) this.box(along, tall, thick, u, y, c, color, { y: yaw, z: tilt }, hide);
    else this.box(thick, tall, along, c, y, u, color, { x: -tilt, y: yaw }, hide);
  }

  flush(b: Build): void {
    for (const [color, data] of this.drain()) b.surface(data, color);
  }

  /**
   * `flush` for a batch of LENSES: each colour becomes one `Build.glowSurface`
   * rather than one cel surface, so a ceiling of fittings is one emissive mesh
   * and not a part per fitting. `overGlass` is `Build.glow`'s, owed by a batch
   * of lit rooms hung in front of `backed` sheets.
   */
  flushGlow(b: Build, opts?: { overGlass?: true }): void {
    for (const [color, data] of this.drain()) b.glowSurface(data, color, opts);
  }

  private drain(): [string, GeometryBuffer][] {
    const out: [string, GeometryBuffer][] = [];
    for (const [color, set] of this.sets) {
      out.push([color, new GeometryBuffer({ positions: set.pos, normals: set.nrm, uvs: set.uv, indices: set.idx })]);
    }
    this.sets.clear();
    return out;
  }
}

// --- the forest's drawing ---------------------------------------------------
//
// Words for things that are not boxes standing square: a member laid between
// two points, a root or a limb bending through several, and the fern that
// grows out of a joint. Shared by every builder the forest has taken — the
// jungle ruin and the temple — so the fig on one is drawn as the fig on the
// other. All VISUAL.

/** Every interval of `[a, b]` left once each cut is taken out of it. */
export function carve(a: number, b: number, cuts: [number, number][]): [number, number][] {
  let out: [number, number][] = [[a, b]];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [s0, s1] of out) {
      if (c1 <= s0 || c0 >= s1) {
        next.push([s0, s1]);
        continue;
      }
      if (c0 > s0) next.push([s0, c0]);
      if (c1 < s1) next.push([c1, s1]);
    }
    out = next;
  }
  return out;
}

/** A point in a structure's own frame. */
export type Point3 = readonly [number, number, number];

/** A writable point, which is what `Mesher` takes. */
export type V3 = [number, number, number];

/**
 * Finished triangles with their winding decided per triangle.
 *
 * `outward` is a HINT, not a normal: the triangle is flipped if Babylon's own
 * face normal — `(v1 - v2) x (v3 - v2)`, `computeNormals` (Babylon's) in a
 * left-handed scene — points away from it. So the ring loops below can walk
 * in whatever order is convenient, and a roof built upside down in the head
 * of whoever edits this still comes out facing the sky.
 */
export class Mesher {
  private positions: number[] = [];
  private indices: number[] = [];

  tri(a: V3, b: V3, c: V3, outward: V3): void {
    const ux = a[0] - b[0];
    const uy = a[1] - b[1];
    const uz = a[2] - b[2];
    const vx = c[0] - b[0];
    const vy = c[1] - b[1];
    const vz = c[2] - b[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    // A degenerate triangle has no normal to give the cel shader, and the
    // rings DO collapse — the ridge ring is a line.
    if (nx * nx + ny * ny + nz * nz < 1e-10) return;
    const flip = nx * outward[0] + ny * outward[1] + nz * outward[2] < 0;
    const order = flip ? [a, c, b] : [a, b, c];
    for (const v of order) {
      this.indices.push(this.positions.length / 3);
      this.positions.push(v[0], v[1], v[2]);
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3, outward: V3): void {
    this.tri(a, b, c, outward);
    this.tri(a, c, d, outward);
  }

  data(): GeometryBuffer {
    const uvs: number[] = [];
    for (let i = 0; i < this.positions.length; i += 3) {
      uvs.push(this.positions[i], this.positions[i + 2]);
    }
    const normals = computeNormals(this.positions, this.indices);
    return new GeometryBuffer({ positions: this.positions, normals, uvs, indices: this.indices });
  }
}

/**
 * A convex solid between two matching faces — `from[i]` joined to `to[i]` —
 * for the shapes a box cannot be: a coat of thatch cut vertical at the eave
 * where a box would be cut square to the slope, and the teeth along a ridge.
 *
 * Each face carries its own vertices, so the normals come out flat and the ink
 * finds its edges as it finds a box's. Every triangle is wound by testing it
 * against the solid's own centroid rather than by the order the caller walked
 * the outline in, which is what lets one helper take a face walked either way
 * round and a mirrored copy of it.
 *
 * **A front face's cross product `(q - p) x (r - p)` points INTO the solid** —
 * `createBox`'s winding and `TerrainField.quad`'s, which is Babylon's
 * left-handed default. This helper shipped with the test the other way round
 * and nothing complained: an inside-out solid draws its FAR faces, each lit as
 * if it faced the eye, so a slab of slate or thatch looked right to within its
 * own thickness. What gave it away was the smithy's gables, where half a metre
 * of it put the wall head as a ledge across the gable and the flue in front of
 * the stone — and the cottage's ridge teeth, which had never been visible.
 */
export function convexSolid(b: Build, from: Point3[], to: Point3[], color: string): void {
  const all = [...from, ...to];
  const c = [0, 1, 2].map((i) => all.reduce((sum, p) => sum + p[i], 0) / all.length);
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const face = (pts: Point3[]): void => {
    const f = [0, 1, 2].map((i) => pts.reduce((sum, p) => sum + p[i], 0) / pts.length);
    for (let i = 1; i + 1 < pts.length; i++) {
      let [p, q, r] = [pts[0], pts[i], pts[i + 1]];
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (n[0] * (f[0] - c[0]) + n[1] * (f[1] - c[1]) + n[2] * (f[2] - c[2]) > 0) [q, r] = [r, q];
      for (const vtx of [p, q, r]) {
        positions.push(vtx[0], vtx[1], vtx[2]);
        uvs.push(vtx[0], vtx[1]);
        indices.push(indices.length);
      }
    }
  };
  face(from);
  face(to);
  for (let i = 0; i < from.length; i++) {
    const j = (i + 1) % from.length;
    face([from[i], from[j], to[j], to[i]]);
  }
  const normals = computeNormals(positions, indices);
  b.surface(new GeometryBuffer({ positions, normals, uvs, indices }), color);
}

/** Where a member laid from `a` to `c` along its own Z stands, and how it is turned. */
export function orient(a: Point3, c: Point3): { len: number; mid: Point3; rot: { x: number; y: number } } {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const dz = c[2] - a[2];
  const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
  return {
    len,
    mid: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2],
    // Babylon turns a part by Z, then X, then Y: X tips its +Z end DOWN by
    // the angle, and Y then swings it round to its bearing.
    rot: { x: -Math.asin(Math.max(-1, Math.min(1, dy / len))), y: Math.atan2(dx, dz) },
  };
}

/** A flat member laid from `a` to `c`: a rafter, a beam, a fern's blade. */
export function slab(b: Build, a: Point3, c: Point3, wide: number, thick: number, color: string): void {
  const o = orient(a, c);
  b.box(wide, thick, o.len, o.mid[0], o.mid[1], o.mid[2], color, o.rot);
}

/**
 * A round member from `a` (diameter `da`) to `c` (diameter `dc`): a root, a
 * limb, a stem. Run on past both ends by a little, so a chain of them reads as
 * one thing bending rather than as a string of sausages.
 */
export function limb(b: Build, a: Point3, c: Point3, da: number, dc: number, color: string, tess = 6): void {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const dz = c[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.01) return;
  // A cylinder's axis is its Y: X tips that axis toward +Z, then Y swings it.
  b.cyl(len + Math.min(da, dc) * 0.5, dc, da, tess, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, color, {
    x: Math.acos(Math.max(-1, Math.min(1, dy / len))),
    y: Math.atan2(dx, dz),
  });
}

/** A chain of `limb`s through `pts`, tapering from `d0` to `d1` along its length. */
export function rope(b: Build, pts: readonly Point3[], d0: number, d1: number, color: string, tess = 6): void {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  let run = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
    const da = d0 + ((d1 - d0) * run) / total;
    run += seg;
    const dc = d0 + ((d1 - d0) * run) / total;
    limb(b, pts[i - 1], pts[i], da, dc, color, tess);
  }
}

/** Which way a blade leaves its crown: bearing `a` round Y, `e` up from level. */
export const heading = (a: number, e: number): Point3 => [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
export const stepAlong = (p: Point3, v: Point3, s: number): Point3 => [p[0] + v[0] * s, p[1] + v[1] * s, p[2] + v[2] * s];

/** The fresh fronds of a fern on a building: the palms' olive, a shade down. */
const FERN_LIT = "#55703d";

/**
 * A fern rooted in a crack: the forest floor's own (`layFern`), fewer fronds of
 * it and plainer, `size` metres to a frond. Low by construction (`size` 0.8
 * stands under half a metre), because a fern is something you walk through and
 * anything soft at chest height has to be solid or absent (`buildFernClump`).
 * `perched` lets its old fronds hang past the ledge it grows on; otherwise they
 * lie on the floor. Matte and still, so it goes into the block's palette.
 *
 * It takes from `rnd` one number for its count, one for its turn and five a
 * frond, whatever it spends, so the rest of a building stays where it was.
 */
export function fern(b: Build, x: number, y: number, z: number, size: number, rnd: () => number, perched = false): void {
  const n = 5 + Math.floor(rnd() * 3);
  const first = rnd();
  for (let i = 0; i < n * 5; i++) rnd();
  const lit = newSheet();
  const shade = newSheet();
  // Its fronds leave 0.1 over the origin, so it is sunk by most of that.
  const SINK = 0.07;
  layFern(mulberry32(Math.floor(first * 4294967296)), first * Math.PI * 2, n, 8, perched ? -1 : SINK + 0.03, lit, shade);
  for (const [sheet, color] of [
    [lit, FERN_LIT],
    [shade, CREEPER],
  ] as const) {
    if (!sheet.indices.length) continue;
    const part = b.surface(sheetData(sheet), color);
    part.position.set(x, y - SINK * size, z);
    part.scaling.set(size, size, size);
  }
}

/**
 * Creeper hanging down a face from its head: strands of irregular length,
 * longest in the middle of the run, each leafed alternately down its length.
 * A strand stops short of whatever `floor` says is under it — a window's head,
 * a door's — so the curtain frames an opening rather than hanging across it.
 */
export function curtain(
  b: Build,
  s: Side,
  plane: number,
  u0: number,
  u1: number,
  yTop: number,
  reach: number,
  out: number,
  rnd: () => number,
  floor: (u: number) => number,
): void {
  if (u1 - u0 < 0.3) return;
  for (let u = u0 + rnd() * 0.08; u < u1; u += 0.12 + rnd() * 0.14) {
    const q = (u - u0) / (u1 - u0);
    const env = Math.sqrt(Math.max(0, Math.sin(Math.PI * q)));
    const bottom = Math.max(yTop - reach * env * (0.3 + 0.7 * rnd()), floor(u));
    if (yTop - bottom < 0.12) continue;
    onFace(b, s, plane, u, (yTop + bottom) / 2, 0.03 + rnd() * 0.035, yTop - bottom, 0.035, out, CREEPER, (rnd() - 0.5) * 0.05);
    let side = rnd() < 0.5 ? -1 : 1;
    for (let y = yTop - 0.05 - rnd() * 0.1; y > bottom + 0.04; y -= 0.16 + rnd() * 0.14) {
      const lu = u + side * (0.04 + rnd() * 0.04);
      onFace(b, s, plane, lu, y, 0.15 + rnd() * 0.09, 0.09 + rnd() * 0.06, 0.025, out + 0.02 + rnd() * 0.02, rnd() < 0.3 ? FIG_LEAF_LIT : CREEPER, side * (0.35 + rnd() * 0.5));
      side = -side;
    }
  }
}

/** One creeper leaf hanging off a stem at bearing `a` and drooping, `s` its size. */
export function creeperLeaf(b: Build, x: number, y: number, z: number, a: number, s = 1): void {
  b.box(0.15 * s, 0.02, 0.1 * s, x + Math.sin(a) * 0.07 * s, y, z + Math.cos(a) * 0.07 * s, CREEPER, { y: a + Math.PI / 2, z: 0.55 });
}

/**
 * A creeper stem up a post standing at (`x`, `z`), `ox`/`oz` off its axis, from
 * `y0` to `y1`, with the leaves in twos and threes along it — walked by `seed`
 * so two vines on one placement do not leaf alike. The stilt hut's vine, and
 * the boardwalk's and the stair's, which stand beside it.
 */
export function creeperClimb(b: Build, seed: number, x: number, z: number, y0: number, y1: number, ox: number, oz: number): void {
  if (y1 - y0 < 0.3) return;
  b.box(0.035, y1 - y0, 0.035, x + ox, (y0 + y1) / 2, z + oz, CREEPER, { x: oz * 0.04, z: -ox * 0.04 });
  const out = Math.atan2(ox, oz);
  let i = 0;
  for (let y = y0 + 0.15; y < y1 - 0.05; i++) {
    const r = (i * 7 + seed) % 5;
    for (let j = 0; j < 2 + (r % 2); j++) {
      creeperLeaf(b, x + ox, y - j * 0.05, z + oz, out + (j - 1) * 0.8 + (r - 2) * 0.15, 0.8 + ((i + j) % 3) * 0.15);
    }
    y += 0.18 + r * 0.04;
  }
}

// --- round solids, bars and the batch they are laid into ---------------------
//
// Words for anything round drawn in planar facets, and the one batch a
// detailed building lays its drawing into. Shared by the desert set and the
// structures set (the silo). All VISUAL: nothing here declares a collider.

/** A whole turn. */
export const TAU = Math.PI * 2;
/** The underside of a thing standing on a roof or a floor, which nothing sees. */
export const HIDE_DOWN = 1 << 3;
/** A bar's two end caps, which are its local Z faces and a few millimetres square. */
export const NO_ENDS = (1 << 4) | (1 << 5);

/** The batch every piece of a building drawn with these words is laid into. */
export class Lay {
  readonly sb = new StoneBatch();
  private readonly ms = new Map<string, Mesher>();

  m(color: string): Mesher {
    let m = this.ms.get(color);
    if (!m) this.ms.set(color, (m = new Mesher()));
    return m;
  }

  flush(b: Build): void {
    this.sb.flush(b);
    for (const [color, m] of this.ms) b.surface(m.data(), color);
    this.ms.clear();
  }
}

/**
 * The sides of an `n`-sided frustum from apothem `r0` at `y0` to `r1` at
 * `y1`, flat 0 facing `phase`. Every facet is a planar trapezoid, which is
 * what the cel shader's per-facet light needs from anything round.
 */
export function band(m: Mesher, n: number, phase: number, r0: number, y0: number, r1: number, y1: number, cx = 0, cz = 0): void {
  const k0 = 1 / Math.cos(Math.PI / n);
  const slope = (r0 - r1) / (y1 - y0);
  for (let k = 0; k < n; k++) {
    const a0 = phase + ((k - 0.5) * TAU) / n;
    const a1 = phase + ((k + 0.5) * TAU) / n;
    const am = phase + (k * TAU) / n;
    const p = (a: number, r: number, y: number): V3 => [cx + Math.sin(a) * r * k0, y, cz + Math.cos(a) * r * k0];
    m.quad(p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1), [Math.sin(am), slope, Math.cos(am)]);
  }
}

/** A flat ring between apothems `rOut` and `rIn` at `y`, facing up (or down). */
export function disc(m: Mesher, n: number, phase: number, rOut: number, rIn: number, y: number, up = true, cx = 0, cz = 0): void {
  const k0 = 1 / Math.cos(Math.PI / n);
  for (let k = 0; k < n; k++) {
    const a0 = phase + ((k - 0.5) * TAU) / n;
    const a1 = phase + ((k + 0.5) * TAU) / n;
    const p = (a: number, r: number): V3 => [cx + Math.sin(a) * r * k0, y, cz + Math.cos(a) * r * k0];
    m.quad(p(a0, rOut), p(a1, rOut), p(a1, rIn), p(a0, rIn), [0, up ? 1 : -1, 0]);
  }
}

/** A closed drum: its sides and its top. */
export function drum(m: Mesher, n: number, phase: number, r0: number, y0: number, r1: number, y1: number): void {
  band(m, n, phase, r0, y0, r1, y1);
  disc(m, n, phase, r1, 0, y1);
}

/**
 * A dome laid in COURSES along a profile `[apothem, y][]`: each course a
 * frustum, each set a few centimetres inside the head of the one below, so
 * the up-facing ledge between them is a lit line round the dome — the bed
 * joint of a course of tile, and what the cel bands would otherwise draw as
 * contour rings on a smooth shell.
 */
export function courses(m: Mesher, n: number, phase: number, prof: readonly [number, number][], step: number, cx = 0, cz = 0): void {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [r0, y0] = prof[i];
    const [r1, y1] = prof[i + 1];
    const last = i + 2 === prof.length;
    const lo = i === 0 ? r0 : r0 - step / 2;
    const hi = last ? r1 : r1 + step / 2;
    band(m, n, phase, lo, y0, hi, y1, cx, cz);
    if (!last) disc(m, n, phase, hi, r1 - step / 2, y1, true, cx, cz);
    else if (r1 > 0) disc(m, n, phase, r1, 0, y1, true, cx, cz);
  }
}

/**
 * A pointed dome's profile over apothem `R` at `y0`, `H` to the apex: a
 * short vertical stilt, then a two-centred arc in `count` courses, which is
 * the shape of every tiled dome between Baghdad and Isfahan.
 */
export function domeProfile(R: number, y0: number, H: number, stilt: number, count: number): [number, number][] {
  const h = H - stilt;
  const rho = (R * R + h * h) / (2 * R);
  const top = Math.acos((rho - R) / rho);
  const out: [number, number][] = [
    [R, y0],
    [R, y0 + stilt],
  ];
  for (let i = 1; i <= count; i++) {
    const th = (top * i) / count;
    out.push([Math.max(0, R - rho + rho * Math.cos(th)), y0 + stilt + rho * Math.sin(th)]);
  }
  return out;
}

/** A bar from `a` to `c`: rebar, a conduit, an aerial's element. */
export function rod(lay: Lay, a: Point3, c: Point3, r: number, color: string = IRON): void {
  const o = orient(a, c);
  lay.sb.box(r, r, o.len, o.mid[0], o.mid[1], o.mid[2], color, o.rot, NO_ENDS);
}

/** A round member from `a` to `c` with planar facets and closed ends. */
export function log(m: Mesher, a: V3, c: V3, r: number, n: number): void {
  eye(m, a, [c[0] - a[0], c[1] - a[1], c[2] - a[2]], r, r, Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), n, true, true);
}

/**
 * A frustum along an arbitrary axis: from radius `r0` at `at` to `r1` at
 * `len` along `dir`, `n` planar sides, and a cap on its far end (and its
 * near one, when asked). A dome's glass eye is two of them.
 */
export function eye(m: Mesher, at: V3, dir: V3, r0: number, r1: number, len: number, n: number, cap = true, base = false): void {
  const l = Math.hypot(dir[0], dir[1], dir[2]);
  const ax: V3 = [dir[0] / l, dir[1] / l, dir[2] / l];
  const t: V3 = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const e1n: V3 = [ax[1] * t[2] - ax[2] * t[1], ax[2] * t[0] - ax[0] * t[2], ax[0] * t[1] - ax[1] * t[0]];
  const el = Math.hypot(e1n[0], e1n[1], e1n[2]);
  const e1: V3 = [e1n[0] / el, e1n[1] / el, e1n[2] / el];
  const e2: V3 = [ax[1] * e1[2] - ax[2] * e1[1], ax[2] * e1[0] - ax[0] * e1[2], ax[0] * e1[1] - ax[1] * e1[0]];
  const p = (a: number, r: number, h: number): V3 => {
    const c = Math.cos(a) * r;
    const s = Math.sin(a) * r;
    return [at[0] + ax[0] * h + e1[0] * c + e2[0] * s, at[1] + ax[1] * h + e1[1] * c + e2[1] * s, at[2] + ax[2] * h + e1[2] * c + e2[2] * s];
  };
  const tip: V3 = [at[0] + ax[0] * len, at[1] + ax[1] * len, at[2] + ax[2] * len];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU;
    const a1 = ((i + 1) / n) * TAU;
    const am = (a0 + a1) / 2;
    const out: V3 = [e1[0] * Math.cos(am) + e2[0] * Math.sin(am), e1[1] * Math.cos(am) + e2[1] * Math.sin(am), e1[2] * Math.cos(am) + e2[2] * Math.sin(am)];
    m.quad(p(a0, r0, 0), p(a1, r0, 0), p(a1, r1, len), p(a0, r1, len), out);
    if (cap) m.tri(tip, p(a0, r1, len), p(a1, r1, len), ax);
    if (base) m.tri(at, p(a1, r0, 0), p(a0, r0, 0), [-ax[0], -ax[1], -ax[2]]);
  }
}
