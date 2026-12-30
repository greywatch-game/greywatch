/**
 * GrenadeFx.ts — The PICTURE of the grenade pool: every flight's body
 * tumbling through the air, the fuse pip blinking, a fire's flames, and the
 * six billowed layers of a blast (`BlastFx`).
 * Owns: one `GrenadeBody` per simulation slot (`bodies`, two pieces of the
 * kits our renderer draws — `entities/pieces.ts`, `BABYLON_EXIT.md` X4.4b —
 * which `Game.drawPieces` hands it), one `FirePatch` per fire slot — its
 * burning ground and its flames, laid at the ignition (`fires`:
 * `Game.flamePull`, `render/FlameDraw.ts`) — the `BlastFx` a blast and an
 * ignition are drawn in, and its own floor probe for the fires. All FIXED SIZE
 * and built once; no mesh is made of any of it.
 * Invariants: it READS `GrenadeSystem` and never writes it — the pools through
 * `flights` and `fireSlots` (read-only by type), everything else as a call
 * `Game` makes from the simulation's events (`blast` on `onBlast`, `ignite` on
 * `onIgnited`, `burntOut` on `onBurntOut`). Nothing here decides where a
 * grenade goes, whom a blast hurts or where a fire burns, and every random in
 * it is a PICTURE's (`Math.random`, never a round stream). The authority never
 * builds one: the simulation half is all `src/sim/SimCore.ts` holds.
 * Contract: `docs/grenades.md`.
 *
 * Split out of `GrenadeSystem` on the line `CombatFx` is split on: the
 * simulation keeps the name, the pools and every rule, and
 * this file keeps everything a GPU is needed for. It is handed the instance by
 * `Game` and holds no other system.
 *
 * - **A body follows its SLOT and starts over on a new FLIGHT.** A slot's
 *   `id` is monotonic and never reused, so a body that sees a different id in
 *   its slot gives the new flight its own attitude (a random tumble start — a
 *   picture, so nothing has to reproduce it) before it is shown, and a slot
 *   that is no longer live is hidden on the next `update`. `update` runs
 *   straight after `GrenadeSystem.update` every frame either runs, so a
 *   grenade that went off is gone on the frame its fireball appears.
 * - **The tumble reads the SPEED**, `|vel| · dt` metres of roll a frame, so a
 *   rolling grenade rolls and a resting one is still — the same metres
 *   `net/NetGrenades` reads off the distance its ghost covered, through the
 *   same `GrenadeBody`.
 * - **A fire's floor is its OWN probe** (`FirePatch.lay`), once, at the
 *   ignition, with this file's ray buffer and never the simulation's, which a
 *   probe raised from inside `onIgnited` would otherwise be writing over.
 */
import { CONFIG } from "../config";
import { grenadeParts, pipLit } from "../entities/GrenadeModel";
import { molotovPieceParts } from "../entities/MolotovModel";
import { Piece, pieceKit, type PieceKits, PieceNode } from "../entities/pieces";
import type { ThrowableId } from "../entities/throwables";
import { Vector3, type Vector3Like } from "../math";
import type { CelMaterialFactory } from "../shaders/CelShader";
import type { FlameMaterial } from "../shaders/FlameShader";
import type { EnvironmentSpec } from "../world/environment";
import { newRayHit, type RayWorld } from "../world/RayWorld";
import { TerrainField } from "../world/TerrainField";
import { BlastFx } from "./BlastFx";
import { FirePatch } from "./FirePatch";
import { FireSmoke } from "./FireSmoke";
import {
  type BlastGround,
  type GrenadeSystem,
} from "./GrenadeSystem";

/**
 * One grenade on screen — a frag with its pip, and a bottle — and the moves a
 * flight makes on it. Both are built into every one and `kind` says which is
 * out, for the reason the simulation's slot serves both. Each is a PIECE of
 * its kit (`entities/pieces.ts`): our renderer draws it, and neither is a
 * mesh (`BABYLON_EXIT.md` X4.4b).
 *
 * Exported because two pools draw a grenade: this file's, from the local
 * simulation, and `net/NetGrenades`', from the wire. They have to be the same
 * object on screen tumbling at the same rates, and the way that stays true is
 * one set of moves rather than two that agree on the day they were written.
 */
export class GrenadeBody {
  /** The frag: its body, and the fuse pip hung from it — the tell, which blinks faster as the fuse runs out. */
  readonly frag: Piece;
  /** The bottle, when this flight is a molotov: its body, neck, cloth and lit wick. Hidden otherwise. */
  readonly bottle: Piece;
  /** Which of the two is on screen, or null while hidden. */
  private shown: ThrowableId | null = null;

  constructor(kits: Pick<PieceKits, "frag" | "bottle">) {
    this.frag = new Piece(kits.frag);
    this.bottle = new Piece(kits.bottle);
  }

  /** The node a `kind`'s position lives on: its root. */
  private body(kind: ThrowableId): PieceNode {
    return kind === "molotov" ? this.bottle.root : this.frag.root;
  }

  /**
   * A new flight's attitude to tumble from, so twenty grenades are not all
   * facing the same way. `Math.random` is fine here and only here: this is an
   * effect, not world building — nothing navigates by it and no other client
   * has to reproduce it.
   */
  begin(): void {
    const r = this.frag.root.rotation;
    r.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.bottle.root.rotation.copyFrom(r);
  }

  /** Puts `kind`'s body on screen, and takes the other one off if it was. */
  show(kind: ThrowableId): void {
    if (this.shown === kind) return;
    this.hide();
    this.shown = kind;
    // Every part of it: a switch is not inherited, so a bottle that only
    // showed its body would leave the rag behind.
    const nodes = (kind === "molotov" ? this.bottle : this.frag).nodes;
    for (let i = 0; i < nodes.length; i++) nodes[i].visible = true;
  }

  /** Where the flight is. */
  place(kind: ThrowableId, x: number, y: number, z: number): void {
    this.body(kind).position.set(x, y, z);
  }

  /**
   * `metres` of roll: a frag turns on two axes, a bottle end over end, which
   * is the one axis a cylinder shows it on.
   */
  tumble(kind: ThrowableId, metres: number): void {
    const bottle = kind === "molotov";
    const body = this.body(kind);
    body.rotation.x += metres * (bottle ? 0.9 : 2.4);
    body.rotation.z += metres * (bottle ? 0.25 : 1.7);
  }

  /**
   * The tell, off the fraction of fuse left — `pipLit`, from the model file,
   * so a grenade drawn off the wire blinks in step with a simulated one. A
   * bottle has no fuse to tell; its lit rag is the tell and it is always lit.
   */
  fuse(kind: ThrowableId, left: number): void {
    if (kind !== "molotov") this.frag.nodes[1].visible = pipLit(left);
  }

  hide(): void {
    if (this.shown === null) return;
    this.shown = null;
    for (const n of this.frag.nodes) n.visible = false;
    for (const n of this.bottle.nodes) n.visible = false;
  }
}

/** One fire slot's picture: its patch, which fire it is drawing (`-1` while none), and how it burns. */
export interface FireView {
  id: number;
  readonly patch: FirePatch;
  /** The fire's middle, which the patch's positions are about. */
  readonly at: Vector3;
  /** How far it has spread, 0 to 1 over `fire.grow`. */
  caught: number;
  /** How much is left of it: 1 until the last `fire.fade` seconds, then down to 0. */
  left: number;
}

/** What this view reads of the simulation — the pools, and nothing it could write. */
type GrenadeReader = Pick<GrenadeSystem, "flights" | "fireSlots">;

export class GrenadeFx {
  /** One body a simulation slot, by slot: what `Game.drawPieces` hands our renderer. */
  readonly bodies: GrenadeBody[] = [];
  /** The flight each body is drawing — its slot's `id` — or -1 while hidden. */
  private readonly drawing: number[] = [];
  /** One picture a fire slot, by slot: what `Game.flamePull` hands our renderer. */
  readonly fires: readonly FireView[];
  /**
   * The world's one fire material (`CelMaterialFactory.getFlame`), asked
   * here where the flames' source mesh wore it until X4.4d: its `values` are
   * what our renderer draws every fire with, and its `emissiveColor` what the
   * glow reads.
   */
  readonly flameMaterial: FlameMaterial;
  /**
   * The blast's picture — six of its eight layers — whose batches and
   * icospheres `Game.drawBlasts` hands our renderer (`BABYLON_EXIT.md`
   * X4.4c).
   */
  readonly blasts: BlastFx;
  /** The smoke over whatever is burning: the fires here, and the map's barrels. */
  readonly smoke = new FireSmoke();
  /** What a flame stands on: the same pair the flight lands on, read with this file's own buffer. */
  private rays: RayWorld | null = null;
  private terrain: TerrainField = new TerrainField();
  private readonly hit = newRayHit();

  /**
   * The frag's kit and the bottle's, built here once — where the first
   * grenade's meshes were made until `BABYLON_EXIT.md` X4.4b, so their
   * materials are asked of the factory at the same point in its order — and
   * shared with the wire's pool (`net/NetGrenades`), whose grenades are the
   * same objects.
   */
  readonly kits: Pick<PieceKits, "frag" | "bottle">;

  constructor(
    mats: CelMaterialFactory,
    private readonly sim: GrenadeReader,
  ) {
    this.blasts = new BlastFx(mats);
    this.kits = {
      frag: pieceKit("frag", grenadeParts(mats, "grenade0")),
      bottle: pieceKit("bottle", molotovPieceParts(mats, "molotov0")),
    };
    for (let i = 0; i < CONFIG.grenade.poolSize; i++) {
      this.bodies.push(new GrenadeBody(this.kits));
      this.drawing.push(-1);
    }

    this.flameMaterial = mats.getFlame();
    this.fires = Array.from({ length: CONFIG.molotov.fires }, () => ({
      id: -1,
      patch: new FirePatch(),
      at: new Vector3(),
      caught: 0,
      left: 0,
    }));
  }

  /** The floor a flame stands on, as a backstop under the colliders. */
  setTerrain(terrain: TerrainField): void {
    this.terrain = terrain;
  }

  /** And the colliders over it, with the map's burning barrels. Null while no map is installed. */
  setWorld(rays: RayWorld | null, barrels: readonly Vector3Like[]): void {
    this.rays = rays;
    this.smoke.setWorld(rays, barrels);
  }

  /**
   * The only thing in here a map's look reaches: what colour the blast dust
   * is. Called from `installMap` with the environment the map was built
   * against.
   */
  setEnvironment(env: EnvironmentSpec): void {
    this.blasts.setEnvironment(env);
  }

  /**
   * Poses every flight and every fire off the simulation's pools, and ages the
   * blasts. Called straight after `GrenadeSystem.update`, every frame that
   * runs.
   */
  update(dt: number): void {
    const g = CONFIG.grenade;
    const flights = this.sim.flights;
    for (let i = 0; i < flights.length; i++) {
      const n = flights[i];
      const body = this.bodies[i];
      if (!n.live) {
        if (this.drawing[i] >= 0) {
          body.hide();
          this.drawing[i] = -1;
        }
        continue;
      }
      if (this.drawing[i] !== n.id) {
        // A new flight in this slot — see the header.
        this.drawing[i] = n.id;
        body.begin();
        body.show(n.kind);
      }
      body.place(n.kind, n.pos.x, n.pos.y, n.pos.z);
      body.fuse(n.kind, n.fuse / g.fuse);
      if (!n.resting) {
        const v = n.vel;
        body.tumble(n.kind, Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) * dt);
      }
    }

    const slots = this.sim.fireSlots;
    for (let i = 0; i < slots.length; i++) {
      const f = slots[i];
      const set = this.fires[i];
      if (f.t < 0 || set.id !== f.id) continue;
      set.caught = Math.min(1, f.t / CONFIG.molotov.fire.grow);
      set.left = Math.min(1, Math.max(0, (CONFIG.molotov.fire.life - f.t) / CONFIG.molotov.fire.fade));
    }

    this.blasts.update(dt);
    this.smoke.update(dt);
  }

  /** A blast — the six billowed layers, on `GrenadeSystem.onBlast`. */
  blast(at: Vector3Like, power: number, ground: BlastGround): void {
    this.blasts.blast(at, power, ground);
  }

  /**
   * A fire starting, on `GrenadeSystem.onIgnited`: its patch laid on the
   * floor, and the ignition — the one blast's own flash and fireball at
   * `molotov.ignition` of a frag, its sparks on the same scale, and a column
   * at `molotov.smoke`, but no surge and no burning fragments, because petrol
   * going up is a whoosh and not a pressure wave.
   */
  ignite(id: number, at: Vector3Like): void {
    const slots = this.sim.fireSlots;
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].id !== id) continue;
      const set = this.fires[i];
      set.id = id;
      set.caught = 0;
      set.left = 1;
      set.at.copyFrom(at);
      set.patch.lay(at, this.rays, this.terrain, this.hit);
      break;
    }
    const m = CONFIG.molotov;
    this.blasts.ignite(at, m.ignition, m.smoke);
    this.smoke.ignite(id, at);
  }

  /** The fire `ignite` named is out — on `GrenadeSystem.onBurntOut`. */
  burntOut(id: number): void {
    for (const set of this.fires) if (set.id === id) set.id = -1;
    this.smoke.burntOut(id);
  }

  /**
   * Everything off the screen — every body, every flame and every cloud —
   * beside `GrenadeSystem.reset`, wherever the map under it is thrown away. A
   * cloud left up would hang over terrain that no longer exists.
   */
  reset(): void {
    for (let i = 0; i < this.bodies.length; i++) {
      this.bodies[i].hide();
      this.drawing[i] = -1;
    }
    for (const set of this.fires) set.id = -1;
    this.blasts.reset();
    this.smoke.reset();
  }
}
