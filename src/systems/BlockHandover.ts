/**
 * systems/BlockHandover.ts — The map's world as OUR renderer draws it: its
 * BLOCKS and, since X3.5, its LANDFORM in the main pass (`BABYLON_EXIT.md`
 * X3.3, X3.5), and since X3.6a its shadow CASTERS in our renderer's shadow
 * maps — since X3.6b the lamps' atlas too, since X3.6c the reflection bake,
 * since X3.6d the emissive palette's share of the glow's mask, and since
 * X3.6e that palette's main pass — and since X3.7b with NO FALLBACK: which
 * surfaces are ours (since X6.1g every surface the world keeps, or the world
 * fails — no build makes a Babylon mesh of any); their arrays handed
 * over on the way past the build; the map cut once it is filed; and the
 * refusal, a failure being the world's (`Game.worldFailed`) rather than a
 * handback — and since X4.4d the map's FIRES, taken from the build as the
 * blocks are and handed to our renderer's fire draw (`render/FlameDraw.ts`),
 * so a round made Babylon no mesh of any surface but the glazing (and since
 * X4.6e none, the glazing ours too).
 * Owns: `BlockHandover` — our renderer's `WorldBlocks`, each surface of
 * ours's reach key (the block its record is filed under), which of them are
 * the emissive PALETTE, which of them cast, which a probe's bake draws and
 * which the glow's mask draws, the FIRES taken until the install hands them
 * to the fire draw and, after it, what the pull reads of each (`fires`: its
 * name, its block, its sphere and whether it glows, in birth order), the
 * refusal held until the install (`refusal`), whose world the install is
 * (`owner`, latched at the install and handed back with its failure) and
 * the install's failure, once it failed (`failure`), the material epoch
 * last copied, and the build's scatter FIELD until the map is cut (X3.4b).
 * Invariants: a surface is OURS — answered `true` to `onSurface`, made no
 * mesh — if our pipeline draws it in every pass exactly as Babylon would:
 * block-merged or the LANDFORM (`WorldSurface.landform`: the floor's
 * patches, the rim's runs and the map-wide road merge, which the BUILD
 * marks and nothing here guesses), at identity, never written after its
 * build (`updatable` is a breakable pane's), and on a cel material that
 * keeps a recipe (`CelMaterialFactory.celRecipe`: no glazing, no cloth, no
 * emissive) — or the emissive PALETTE, block-merged at identity with its
 * slots, ours in its main pass, its bake, its shadows and — unless it is
 * `noGlow`, read PER SURFACE at the take — its glow mask — or a FIRE
 * (`isFlame`: a `FlameMaterial` merge), block-merged at identity, never
 * `updatable`, never a caster, with its normals and uvs, ours in the main
 * pass and — unless it is `noGlow` — the glow's mask, and in no bake and no
 * shadow (`FINDINGS.md` 51: no bake has ever drawn a fire); and that test is
 * asked of the surface's RECORD, never of a mesh (X3.7a: the identity off
 * the part's own transform, the blend off the material, `blends`, and
 * rendering group 0 on the layer mask every camera sees by construction,
 * those being what Babylon made every world mesh with while it was made
 * one) — or the GLAZING (`takeGlass`, X4.6e). Everything else — a surface
 * that casts, a palette surface, a pane or a fire our renderer cannot hold,
 * or any surface our renderer can hold in no way (which until X6.1g was made
 * a Babylon mesh and refused at the install as one our bake would owe a
 * picture of) — is REFUSED — held to the install, which fails the world on it, and then
 * THROWN in a DEV build (so `npm run merge:hash` cannot pass a map that has
 * one, and the page still reaches the menu). **THE WORLD DRAWS WHOLE OR THE
 * ROUND DOES NOT START** (`BABYLON_EXIT.md` X3.7b): every former handback is
 * the world's failure — a group or a cull our side cannot draw
 * (`WorldBlocks.onFailed`), a surface filed under a block the cull grew no
 * cell for (`WorldCulling.reachBoxOf`), a cut past the device's limits, a
 * main-pass palette pipeline that failed, a main pass our renderer REFUSES
 * (`Renderer.onRefused`), a pass of ours that cannot draw the world it was
 * handed — the shadow maps', the lamps' atlas's, the bake's and the glow
 * mask's: a build or a view that failed, a pipeline failed for the session,
 * a refused mask pass, each told through the failure the install hands
 * over WITH the world (`failFor`, bound to the install's owner, so a pass
 * holds no latch and keeps no listener) — each said ONCE an install (`fail`), our draws
 * stopped there and then, and
 * handed to `Game.worldFailed` with the install's OWNER (`WorldOwner`), so a
 * failure names the map it came from and is never another round's; `Game`
 * takes the round down after the
 * task in hand; nothing goes back to Babylon, which has no mesh to draw it
 * with.
 * Our surfaces are drawn ahead of group 0's alpha-tested meshes, the
 * palette first and the blocks before the landform (`WorldBlocks`'s header
 * says why); what our side draws of the main pass each frame is decided on the GPU,
 * cluster by cluster, from numbers alone — the frame's camera, and the
 * reach and size gate `WorldCulling` decides (`WorldCulling.reachGate`,
 * measured to the box of the cell a block's records grew, and never cutting
 * the landform, which has none — `reachBoxOf`) — so no node is read per
 * frame; the building card waits for our pipelines through the renderer's
 * own cache (`core/PipelineWarmup.ts`), never through this, and a failed
 * pipeline fails the world in the turn its compile settles, under the card;
 * the SCATTER is drawn by our side as instances of its variants
 * (`BABYLON_EXIT.md` X3.4b), each set's parts added to the group of its
 * recipe, and its pieces (its regions) are cut out of the blocks of every
 * group that draws them so — the scatter stays merged into the block
 * ARRAYS, whose spheres, cell boxes and probe region key read it. A surface
 * CASTS as Babylon would have drawn it — into the world's maps
 * (`PASS_CASTS`) if it is not `noShadowCaster` and not blended, a
 * translucent SOLID into the foliage's too (`PASS_SOLID`), and into the
 * lamps' atlas (`PASS_LAMPS`) if it is not `noShadowCaster`, blended or not,
 * as `LocalShadows`' bake drew it — one marked `shadowOnly` being in those
 * maps and in nothing else (`takeShade`) — and the casters are handed to
 * `WorldShadows` and `LampAtlas` together, at slots of the culls apart, on
 * EVERY shadow rung, `off` included, so a rung raised mid-map draws ours
 * (X3.7b); every surface of ours and every part is in a probe's bake
 * (`PASS_PROBE`), the palette with its slots (`WorldBlocks.addEmissive`,
 * `CelMaterialFactory.emissiveRecipe`) whether it casts or not, a FIRE left
 * out as Babylon's bake leaves it (`FINDINGS.md` 51); the palette is a
 * LIGHT SOURCE, which no size gate drops (`LIGHT_SOURCE`), its main pass
 * ours (`WorldBlocks` draws it first), and its mask handed to `WorldGlow`
 * whenever a surface of it glows; the fires go to the fire draw at the
 * install (`FlameDraw.setWorld`), in BIRTH order — the order Babylon made
 * their meshes in while it made any, which was its candidate order and so its
 * active list's — their arrays read there and let go, each one's reach the
 * cell of its block (`WorldCulling.offersBlock`, which `Game`'s pull asks a
 * frame), and a fire, too, is a light source no size gate ever dropped.
 * Never: draws, or reads a material's uniforms — a material reaches our side
 * as its recipe; writes a property on a mesh; hands a surface back.
 * Contract: `docs/rendering.md`, "Our renderer's frame";
 * `BABYLON_EXIT.md` X3.3a, X3.3b, X3.3c, X3.4, X3.4b, X3.5, X3.5b, X3.6a,
 * X3.6b, X3.6c, X3.6d, X3.6e, X3.7a, X3.7b, X3.7c, X4.4d.
 */
import { CONFIG } from "../config";
import { type BlockBox, type CullDiagnostics, NO_DIAGNOSTICS } from "../render/ClusterCull";
import type { FlameDraw, FlameShapeArrays } from "../render/FlameDraw";
import type { GlassDraw, GlassGeometry } from "../render/GlassDraw";
import type { Renderer } from "../render/Renderer";
import type { LampAtlas } from "../render/LampAtlas";
import type { ProbeBake } from "../render/ProbeBake";
import {
  blockKey,
  blockKeyOf,
  LIGHT_SOURCE,
  PASS_CASTS,
  PASS_GLOW,
  PASS_LAMPS,
  PASS_PROBE,
  PASS_SOLID,
  SHADOW_PASSES,
} from "../render/wgsl/clusterCull";
import { LEVEL_ALWAYS, LEVEL_MID, LEVEL_NEAR } from "../render/wgsl/instanceCull";
import { WorldBlocks } from "../render/WorldBlocks";
import type { WorldDepth } from "../render/WorldDepth";
import type { WorldGlow } from "../render/WorldGlow";
import type { WorldShadows } from "../render/WorldShadows";
import type { CelMaterialFactory } from "../shaders/CelShader";
import { isFlame } from "../shaders/FlameShader";
import type { MaterialKey } from "../shaders/MaterialKey";
import { Matrix } from "../math";
import { worldMatrixOf } from "../world/parts";
import type { ScatterField } from "../world/scatterVariants";
import type { WorldGeometry, WorldSurface } from "../world/worldGeometry";
import { blockOf, type WorldCulling } from "./WorldCulling";

/**
 * Whether `material` draws BLENDED — its key's `blended`, which the factory
 * states as it makes it: a see-through pane, and nothing else. It answers
 * what `Material.needAlphaBlendingForMesh` answered for every world mesh
 * the build made while a material was Babylon's (no material stated a
 * `transparencyMode`, and a `ShaderMaterial`'s `needAlphaBlending` option was
 * set on that pane alone; `BABYLON_EXIT.md` X6.1c). Asked of the material
 * alone, so a surface's shadow passes are decided off its record (X3.7a),
 * and a scatter part's — which has no mesh at all — by the same words.
 */
function blends(material: MaterialKey | null): boolean {
  return material?.blended ?? false;
}

/** What the build hands `install`: its records (`GameMap.world`; no mesh since `BABYLON_EXIT.md` X6.1g). */
export interface InstalledWorld {
  readonly world: WorldGeometry;
  /** What each placement piece is of: its `kind` says whether its small parts are dropped far off. */
  readonly layout: { readonly placements: readonly { readonly kind: string }[] };
}

/**
 * Whose world an install is: the map it was built of — named in its
 * failure's console line and toast — as a FRESH object an install, so a
 * failure says which install it came from, and `Game.worldFailed` can tell
 * the round in hand's from the map still standing under the next round's
 * building card (`BABYLON_EXIT.md` X3.7b's review).
 */
export interface WorldOwner {
  readonly id: string;
  readonly name: string;
}

/**
 * One world FIRE as `Game`'s pull reads it (`BlockHandover.fires`): the
 * surface the fire draw holds as `1 + ` its index — its name, the block its
 * record is filed under, whose cell the cull offers or holds back
 * (`WorldCulling.offersBlock`), its world bounding sphere (its record's: the
 * numbers its mesh's bounding info held, at identity), and whether it
 * blooms (`noGlow` read per surface, as `GlowPass` read it per mesh).
 */
export interface WorldFire {
  readonly name: string;
  readonly block: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly glows: boolean;
}

/** A glazing surface taken from the build, held until the install hands it over. */
interface TakenGlass {
  /** Its index in the build — what names its record and its `PaneGroup`. */
  readonly index: number;
  /** Its birth (`WorldSurface.born`): the order the install hands the glazing over in. */
  readonly born: number;
  readonly name: string;
  readonly block: string;
  readonly backed: boolean;
  readonly updatable: boolean;
  /** Its world matrix, as its mesh's `world` uniform would have held it. */
  readonly world: Float32Array;
  readonly geometry: GlassGeometry;
}

/** A fire taken from the build, held until the install hands it over. */
interface TakenFire {
  /** Its index in the build — what names its record. */
  readonly index: number;
  /** Its birth (`WorldSurface.born`): the order the install hands the fires over in. */
  readonly born: number;
  readonly block: string;
  readonly glows: boolean;
  readonly arrays: FlameShapeArrays;
}

export class BlockHandover {
  private readonly blocks: WorldBlocks;
  /**
   * Each surface of ours, by its index in `blocks`: the block its record is
   * filed under, which `install` cuts it against (`WorldCulling.reachBoxOf`)
   * — null for the LANDFORM (`WorldSurface.landform`), as the build marked
   * it.
   */
  private reach: (string | null)[] = [];
  /** Of those, the emissive PALETTE (`WorldBlocks.addEmissive`): ours in every pass. */
  private palette = new Set<number>();
  /** The surfaces that cast, by index. */
  private casting = new Set<number>();
  /** The surfaces a probe's bake draws (`PASS_PROBE`), by index. */
  private probing = new Set<number>();
  /** Of ours, by index: those whose small parts are drawn at any distance (`metadata.allParts`). */
  private whole = new Set<number>();
  /** The surfaces the glow's mask draws (`PASS_GLOW`), by index: the palette's, but for one marked `noGlow`. */
  private glowing = new Set<number>();
  /** The fires (`FlameMaterial` merges) taken from the build, until the install hands them to the fire draw. */
  private taken: TakenFire[] = [];
  /** The installed map's fires, in birth order — fire `k` is the fire draw's surface `1 + k`. */
  private worldFires: WorldFire[] = [];
  /** The glazing taken from the build, until the install hands it to the glazing draw. */
  private takenGlass: TakenGlass[] = [];
  /** A surface this build could not hold: the install fails on it (`refuse`). */
  private refusal: string | null = null;
  /**
   * Whose world this is, latched at `install` and handed back with its
   * failure: null from a `clear` until the next install.
   */
  private owner: WorldOwner | null = null;
  /** Why this install failed, once it did: said once (`fail`). */
  private failure: string | null = null;
  /** `CelMaterialFactory.materialEpoch` as last copied; -1 is never. */
  private epoch = -1;
  /** The build's scatter, held from `onScatter` until `install` hands it over. */
  private field: ScatterField | null = null;
  private readonly removeFrame: () => void;
  private readonly removeRefused: () => void;

  constructor(
    renderer: Renderer,
    private readonly mats: CelMaterialFactory,
    private readonly culling: WorldCulling,
    /** Our renderer's shadow maps, handed the casters (and the install's failure). */
    private readonly shadows: WorldShadows,
    /** Our renderer's lamps' atlas, handed the same casters with them. */
    private readonly lamps: LampAtlas,
    /** Our renderer's reflection bake, handed the world (and the install's failure). */
    private readonly probes: ProbeBake,
    /** Our renderer's share of the glow's mask, handed the world when a palette surface glows. */
    private readonly glow: WorldGlow,
    /** Our renderer's fire draw, handed the map's fires at the install and let go of them at a `clear`. */
    private readonly flames: Pick<FlameDraw, "setWorld" | "clearWorld">,
    /** Our renderer's glazing draw, handed the map's glass at the install (`BABYLON_EXIT.md` X4.6e); its `clear` is the teardown's. */
    private readonly glass: Pick<GlassDraw, "add" | "finish">,
    /**
     * Told, once an install, that the world cannot be drawn, why, and whose
     * install it was — after our draws have stopped. `Game.worldFailed`,
     * which takes the round down after the task in hand (a failure may land
     * inside a render).
     */
    private readonly worldFailed: (reason: string, owner: WorldOwner) => void,
    /** Our culls' diagnostics — `?nocull`, `?nofrustum`, `?cullcheck` (`core/urlOverrides.ts`). */
    diagnostics: CullDiagnostics = NO_DIAGNOSTICS,
  ) {
    this.blocks = new WorldBlocks(
      renderer,
      culling.reachGate,
      { ...CONFIG.graphics.clusters, keepPart: CONFIG.graphics.culling.parts.keep },
      this.failed,
      this.mainPaletteFailed,
      diagnostics,
    );
    this.removeFrame = renderer.onFrame(this.frame);
    this.removeRefused = renderer.onRefused(this.refused);
  }

  /**
   * The build's `BuildOptions.onSurface`: whether our side draws `surface`
   * — see the header for the test — handing its arrays over while they can
   * still be read; `true` and it is ours. A FIRE is taken for the fire draw
   * (`takeFire`). A surface ours cannot hold is refused (`refuse`), which
   * fails the world at the install — no build makes a mesh of it instead
   * (`BABYLON_EXIT.md` X6.1g).
   */
  readonly onSurface = (surface: WorldSurface, index: number): boolean => {
    const { part } = surface;
    const passes = this.passesOf(part.metadata, part.material);
    const key = blockKeyOf(surface.block);
    const p = part.position;
    const r = part.rotation;
    const k = part.scaling;
    // The part's own transform: it has no parent by now (every link is cut
    // before the merge, `parts.ts`), so this is its world matrix being the
    // identity.
    const atIdentity =
      p.x === 0 && p.y === 0 && p.z === 0 &&
      r.x === 0 && r.y === 0 && r.z === 0 &&
      k.x === 1 && k.y === 1 && k.z === 1 &&
      part.rotationQuaternion === null;
    if (isFlame(part.material)) return this.takeFire(surface, index, atIdentity, passes);
    const glass = this.mats.glassKind(part.material);
    if (glass !== null) return this.takeGlass(surface, index, glass === "backed", passes);
    if (onlyCasts(part.metadata)) return this.takeShade(surface, atIdentity, passes, key);
    if ((passes & SHADOW_PASSES) !== 0 && this.mats.celRecipe(part.material)?.twoSided) {
      return this.refuse(`"${part.name}" is an open sheet and casts, which a map of back faces cannot record`);
    }
    // Every surface the main pass takes is in a probe's bake too: Babylon's
    // drew the map's visuals whole but for the glazing, which is never ours.
    let at = this.takeForMainPass(surface, atIdentity, passes | PASS_PROBE, key);
    let drawn = passes | PASS_PROBE;
    if (at === null) {
      drawn = this.palettePasses(surface, atIdentity, passes);
      at = this.holdPalette(surface, atIdentity, drawn, key);
      // The palette is ours whole or the map is refused.
      if (this.mats.emissiveRecipe(part.material) !== null && at === null) {
        return this.refuse(`"${part.name}" wears the emissive palette but is not block-merged at identity with its slots`);
      }
      if (at === null) {
        if ((passes & SHADOW_PASSES) !== 0) {
          return this.refuse(`"${part.name}" casts a shadow but our renderer can hold it in no way`);
        }
        // A surface nothing of ours can hold, which since X4.6e no round
        // builds. Until X6.1g Babylon was made a mesh of it, which the
        // install refused as one our bake would owe a picture of; no mesh
        // is made of it now, and the refusal is held here.
        return this.refuse(`"${part.name}" is a surface our renderer can hold in no way`);
      }
      this.palette.add(at);
    }
    this.reach[at] = surface.landform ? null : (blockOf(part.metadata) ?? "");
    if ((drawn & SHADOW_PASSES) !== 0) this.casting.add(at);
    if ((drawn & PASS_PROBE) !== 0) this.probing.add(at);
    if ((drawn & PASS_GLOW) !== 0) this.glowing.add(at);
    return true;
  };

  /**
   * A FIRE (`isFlame`), taken for our renderer's fire draw — `true`, and it
   * is ours — if our fire program draws it exactly as
   * Babylon would: block-merged at identity, never `updatable` (its
   * positions are world positions nothing rewrites, drawn under an identity
   * matrix as its frozen mesh was), casting nothing (no shadow pass of ours
   * draws a fire, and since X4.4d no layer holds a caster Babylon kept), and
   * with the normals and uvs its vertex stage reads; else REFUSED. It is in
   * no bake, as Babylon's bake left it out of its own (`FINDINGS.md` 51), and
   * in the glow's mask unless it is `noGlow`, read here per surface as
   * `GlowPass` read it per mesh. Its arrays are kept until the install
   * uploads them.
   */
  private takeFire(surface: WorldSurface, index: number, atIdentity: boolean, passes: number): boolean {
    const { part } = surface;
    const block = blockOf(part.metadata);
    const g = part.geometry;
    if (surface.landform) {
      return this.refuse(`the fire "${part.name}" is marked the landform, which is no block's merge, and our fire draw holds only a block's`);
    }
    if (surface.updatable) {
      return this.refuse(`the fire "${part.name}" is updatable, and our fire draw uploads its positions once, at the install`);
    }
    if (block === null || surface.block === null || !atIdentity) {
      return this.refuse(`the fire "${part.name}" is not block-merged at identity, which is all our fire draw can hold`);
    }
    if ((passes & SHADOW_PASSES) !== 0) {
      return this.refuse(`the fire "${part.name}" casts a shadow, which our renderer draws no fire in`);
    }
    if (!g.uvs) {
      return this.refuse(`the fire "${part.name}" has no uvs, which its vertex stage reads`);
    }
    const glows = (part.metadata as { noGlow?: boolean } | null | undefined)?.noGlow !== true;
    this.taken.push({
      index,
      born: surface.born,
      block,
      glows,
      arrays: { positions: g.positions, uvs: g.uvs, indices: g.indices },
    });
    return true;
  }

  /**
   * A GLAZING surface (`CelMaterialFactory.glassKind`), taken for our
   * renderer's glazing draw (`render/GlassDraw.ts`, `BABYLON_EXIT.md` X4.6e) —
   * `true`, and it is ours — if that draw holds it exactly
   * as Babylon drew it: block-merged (its cell is what offers it), casting
   * nothing (no pane of either kind is a caster: `MapBuilder` marks every one
   * `noShadowCaster`), with the normals its stage reads, under the world
   * matrix its mesh would have been composed with (`worldMatrixOf`: a group of
   * one `PaneBlocks` takes as it stands is NOT at identity) and with its
   * positions writable if a break may rewrite them (`updatable`); else
   * REFUSED. It is in no bake, no shadow and no mask, as its mesh was in none.
   * Its arrays are kept until the install uploads them.
   */
  private takeGlass(surface: WorldSurface, index: number, backed: boolean, passes: number): boolean {
    const { part } = surface;
    const block = blockOf(part.metadata);
    const g = part.geometry;
    if (block === null || surface.block === null || surface.landform) {
      return this.refuse(`the glazing "${part.name}" is not block-merged, which is all our glazing draw can hold`);
    }
    if ((passes & SHADOW_PASSES) !== 0) {
      return this.refuse(`the glazing "${part.name}" casts a shadow, which no pane may`);
    }
    if (!g.normals) return this.refuse(`the glazing "${part.name}" has no normals, which its vertex stage reads`);
    this.takenGlass.push({
      index,
      born: surface.born,
      name: part.name,
      block,
      backed,
      updatable: surface.updatable,
      world: Float32Array.from(worldMatrixOf(part, GLASS_WORLD).m),
      geometry: { positions: g.positions, normals: g.normals, colors: g.colors ?? null, uvs: g.uvs ?? null, indices: g.indices },
    });
    return true;
  }

  /**
   * A surface that only CASTS (`metadata.shadowOnly`: a crown's masses, whose
   * leaf casts nothing) — `true`, and it is ours, in the shadow maps alone —
   * if it is a block's, at identity, and casts; else REFUSED, since what is in
   * no pass at all was built for nothing.
   */
  private takeShade(surface: WorldSurface, atIdentity: boolean, passes: number, key: number): boolean {
    const { part } = surface;
    if (surface.block === null || surface.landform || surface.updatable || !atIdentity) {
      return this.refuse(`"${part.name}" only casts and is not block-merged at identity, which is all our shadow maps can hold`);
    }
    if ((passes & PASS_CASTS) === 0) {
      return this.refuse(`"${part.name}" is marked to cast and do nothing else, and casts nothing`);
    }
    const at = this.blocks.addShade(part.name, part.geometry, surface.pieces, passes, key);
    this.reach[at] = blockOf(part.metadata) ?? "";
    this.casting.add(at);
    return true;
  }

  /**
   * `surface` added to the main pass's blocks if our pipeline draws it exactly
   * as Babylon would — see the header for the test, which is the record's —
   * and its index; else null.
   */
  private takeForMainPass(surface: WorldSurface, atIdentity: boolean, passes: number, key: number): number | null {
    const { part } = surface;
    if ((surface.block === null && !surface.landform) || surface.updatable) return null;
    // At the world's own origin; group 0's slot and every camera's mask are
    // every world mesh's (see the header).
    if (!atIdentity) return null;
    const recipe = this.mats.celRecipe(part.material);
    if (!recipe) return null;
    const g = part.geometry;
    if (!g.normals || !g.colors) return null;
    if (recipe.defines.includes("CEL_PALETTE") && !g.uvs2) return null;
    const at = this.blocks.add(part.name, g, recipe, surface.pieces, surface.landform, passes, key);
    if ((part.metadata as { allParts?: boolean } | null)?.allParts === true) this.whole.add(at);
    return at;
  }

  /**
   * The passes a surface the main pass does not take is drawn in by our
   * side: its shadow passes, and if it is the emissive PALETTE
   * (`CelMaterialFactory.emissiveRecipe`) with its slots — drawn as Babylon
   * drew it, at identity, and in rendering group 0 on every camera's layer
   * mask as every world mesh is (see the header) — a probe's bake
   * (`PASS_PROBE`), `LIGHT_SOURCE` (no size gate drops it, as the frame's
   * mesh walk never gated an emissive), and the glow's mask (`PASS_GLOW`)
   * unless this surface is `noGlow` — read here, per surface, as `GlowPass`
   * read it per mesh.
   */
  private palettePasses(surface: WorldSurface, atIdentity: boolean, passes: number): number {
    const { part } = surface;
    if (!atIdentity || !this.mats.emissiveRecipe(part.material) || !part.geometry.uvs2) return passes;
    const glows = (part.metadata as { noGlow?: boolean } | null | undefined)?.noGlow !== true;
    return passes | PASS_PROBE | LIGHT_SOURCE | (glows ? PASS_GLOW : 0);
  }

  /**
   * `surface`, which the main pass does not take, handed over as the
   * emissive PALETTE with its slots for every pass `passes` names, if it is
   * one and its positions are world positions nothing rewrites — a block
   * merge, at identity, never `updatable` — and its index; else null. (A
   * caster Babylon kept was held here for the shadows alone until X4.4d, a
   * layer no build reached: the one surface Babylon kept in a round was the
   * glazing, which casts nothing.)
   */
  private holdPalette(surface: WorldSurface, atIdentity: boolean, passes: number, key: number): number | null {
    if (passes === 0 || surface.block === null || surface.updatable || !atIdentity) return null;
    const { part } = surface;
    const palette = (passes & PASS_PROBE) !== 0 ? this.mats.emissiveRecipe(part.material) : null;
    if (!palette) return null;
    return this.blocks.addEmissive(part.name, part.geometry, surface.pieces, palette, passes, key);
  }

  /**
   * The shadow passes a surface or a part is drawn in, as Babylon would have
   * drawn it: none for a `noShadowCaster` one; the lamps' atlas for every
   * other (`LocalShadows`' bake drew its visuals whatever their material);
   * the world's maps for those Babylon's generators would have been handed
   * (`ShadowSystem.casts`) — not one a generator skips as blended
   * (`transparencyShadow` off) — and the foliage's too for a translucent
   * SOLID (`CelMaterialFactory.isSolid`). The generators' own statement of
   * it is `ShadowSystem.casts`, which the blend test is not in because a
   * generator makes it itself, and the atlas's is `LocalShadows.setWorld`'s
   * filter: each must agree, or a shadow differs by who draws it. The blend
   * is the material's (`blends`), for a
   * surface and a scatter part alike.
   */
  private passesOf(metadata: { noShadowCaster?: boolean } | null | undefined, material: MaterialKey | null): number {
    if (metadata?.noShadowCaster) return 0;
    if (blends(material)) return PASS_LAMPS;
    return PASS_LAMPS | PASS_CASTS | (this.mats.isSolid(material) ? PASS_SOLID : 0);
  }

  /**
   * A surface this build cannot hold: held until `install`, which fails the
   * world on it — the build completes meanwhile, its records kept and nothing
   * drawing the refused surface, and the map it built is torn down whole — and in a DEV build then
   * THROWS, so `npm run merge:hash` refuses the map, the page still reaching
   * the menu (`fail` is told first). Answers `false` for `onSurface`.
   */
  private refuse(why: string): false {
    this.refusal ??= `BlockHandover: ${why} (BABYLON_EXIT.md X3.7b: the world draws whole or the round does not start)`;
    return false;
  }

  /**
   * The build's `BuildOptions.onScatter`: the scatter as our side draws it,
   * kept until `install`.
   */
  readonly onScatter = (field: ScatterField): void => {
    this.field = field;
  };

  /**
   * After the map's build and `WorldCulling.setMap`: cuts the map against
   * the cells its records were filed in, the scatter's sets added as
   * instances and its pieces (`world`'s scatter regions) cut out of the
   * blocks that draw them so, and hands every pass of ours its world — the
   * casters to the shadows on every rung, the world to the bake and the
   * palette's glowing share to the mask — each with the install's failure
   * (`failFor`), which it tells if it cannot draw what it was handed.
   * `owner` is latched for the install's failure, so a production refusal
   * on a map ours took nothing of still fails. A refusal held from the build (thrown after it
   * in a DEV build: `refuse`), a surface or a fire filed
   * under a block no cell was grown for, or a cut that fails, fails the
   * world (`fail`). The fires go to the fire draw first, in birth order
   * (`handFires`).
   */
  install(map: InstalledWorld, owner: WorldOwner): void {
    this.owner = owner;
    const failed = (reason: string): void => this.failFor(owner, reason);
    this.epoch = -1;
    const field = this.field;
    this.field = null;
    if (this.refusal) {
      this.fail(this.refusal);
      // DEV: a page error out of `buildRound` too, which `merge:hash` fails
      // on — after `fail`, so the page still reaches the menu.
      if (import.meta.env.DEV) throw new Error(this.refusal);
      return;
    }
    if (!this.handFires(map)) return;
    if (!this.handGlass(map)) return;
    if (field) {
      field.sets.forEach((set, s) => {
        const near = set.coarse.length > 0 ? LEVEL_NEAR : LEVEL_ALWAYS;
        for (const part of set.parts) {
          // A part wears the block merge's palette material, so a recipe our
          // side cannot keep is one whose blocks it never took either — which
          // a shipped map has none of. A part our side cannot draw for want
          // of an array fails its whole group (`WorldBlocks.addInstanced`),
          // never skipped while its pieces are cut.
          const casts = this.passesOf(part.metadata, part.material);
          if (onlyCasts(part.metadata)) {
            this.blocks.addInstanced(s, part.name, part.geometry, null, casts, near);
            continue;
          }
          const recipe = this.mats.celRecipe(part.material);
          if (recipe) this.blocks.addInstanced(s, part.name, part.geometry, recipe, casts | PASS_PROBE, near);
        }
        // Its coarser drawings, in the picture alone: every other pass takes
        // the near one, whose shadow is the tree's at any distance.
        set.coarse.forEach((parts, k) => {
          for (const part of parts) {
            const recipe = this.mats.celRecipe(part.material);
            if (recipe) this.blocks.addInstanced(s, part.name, part.geometry, recipe, 0, LEVEL_MID + k);
          }
        });
      });
    }
    // Every block surface is measured to the box the cull grew for its block
    // (the landform to one no reach is short of) — the PALETTE's too: past the reach a lit
    // window is `fogColor` written over the SKY. Every other view reads that
    // box to the same picture — the mask (past the reach its pixel is the
    // clear's own), the lamps' atlas (the box holds the surface, so a light's
    // range drops nothing a face would draw), the world's maps (no reach) and
    // a probe's bake (a surface's sphere).
    const boxes: BlockBox[] = [];
    for (let at = 0; at < this.reach.length; at++) {
      const block = this.reach[at];
      const box = this.culling.reachBoxOf(block);
      // The build's contract broken — a surface filed under a block no
      // record grew a cell for — refused.
      if (!box) {
        this.fail(
          block === ""
            ? "the cull grew no cell for a surface of ours that is filed under no block"
            : `the cull grew no cell for block "${block}", which a surface of ours is filed under`,
        );
        return;
      }
      boxes.push(box);
    }
    this.blocks.finish(
      boxes,
      field
        ? {
            cut: (piece) => map.world.pieces[piece]?.list === "scatter",
            sets: field.sets.map((set) => ({
              matrices: set.matrices,
              scales: set.scales,
              levels: set.levels,
              keys: Uint32Array.from({ length: set.scales.length }, (_, i) =>
                blockKey(set.blocks[i * 2], set.blocks[i * 2 + 1]),
              ),
            })),
          }
        : null,
      // The world's maps' slots first, then the atlas's static faces' — on
      // every rung, so a rung raised from `off` mid-map draws ours.
      this.shadows.slots + this.lamps.slots,
      (piece, surface) => {
        if (this.whole.has(surface)) return false;
        const item = map.world.pieces[piece];
        return item?.list === "placements" && SMALL_PART_KINDS.has(map.layout.placements[item.index].kind);
      },
    );
    // The cut can fail in the turn it runs: a group our side cannot draw, or
    // the whole map past the device's limits.
    if (this.failure !== null) return;
    const depth = this.blocks.depth;
    if (this.casting.size > 0 && !depth) {
      this.fail("the casters could not be cut for our shadow maps");
      return;
    }
    // Each pass of ours is handed its world WITH the install's failure, and
    // tells it of whatever it finds it cannot draw — a build or a view that
    // failed, a pipeline failed for the session, a refused mask pass — in
    // whatever turn it finds it: no pass latches anything or keeps a
    // listener, and a failure told for a world since replaced is dropped.
    this.handCasters(depth, failed);
    this.probes.setWorld(this.probing.size > 0 ? this.blocks : null, failed);
    // The palette's main pass is ours whenever there is a palette: the
    // blocks draw it first (`WorldBlocks`), and a failed pipeline of it says
    // so itself (`onPaletteFailed`).
    if (this.glowing.size === 0) return;
    this.glow.setWorld(this.blocks, failed);
  }

  /**
   * The glazing taken from the build, handed to the glazing draw in BIRTH
   * order — the order Babylon made their meshes in while it made any, which
   * was the order of its candidates, and so what broke a tie in either of its
   * sorts — each with its record's world sphere (the numbers its mesh's
   * bounding info held) and the block whose cell offers it; their arrays are
   * read there and let go. False, the world failed, if one is filed under a
   * block no cell was grown for: the build's contract broken.
   */
  private handGlass(map: InstalledWorld): boolean {
    const taken = this.takenGlass.sort((a, b) => a.born - b.born);
    this.takenGlass = [];
    for (const t of taken) {
      const record = map.world.surfaces[t.index];
      if (!record || !this.culling.reachBoxOf(t.block)) {
        this.fail(`the cull grew no cell for block "${t.block}", which the glazing "${t.name}" is filed under`);
        return false;
      }
      const b = record.bounds;
      this.glass.add(
        t.name,
        t.index,
        t.geometry,
        t.world,
        t.backed,
        { x: b.centerX, y: b.centerY, z: b.centerZ, radius: b.radius },
        t.block,
        t.updatable,
      );
    }
    this.glass.finish();
    return true;
  }

  /**
   * The fires taken from the build, handed to the fire draw in BIRTH order —
   * the order Babylon made their meshes in while it made any, which was the
   * order of its candidates and so of its active list: the glow mask's order
   * and the opaque sort's tie-break — each with what the pull reads of it
   * off its RECORD (`fires`); their arrays are read there and let go. False,
   * the world failed, if one is filed under a block no cell was grown for:
   * the build's contract broken.
   */
  private handFires(map: InstalledWorld): boolean {
    const taken = this.taken.sort((a, b) => a.born - b.born);
    this.taken = [];
    const fires: WorldFire[] = [];
    for (const t of taken) {
      const record = map.world.surfaces[t.index];
      if (!record || !this.culling.reachBoxOf(t.block)) {
        this.fail(`the cull grew no cell for block "${t.block}", which the fire "${record?.name ?? t.index}" is filed under`);
        return false;
      }
      const b = record.bounds;
      fires.push({ name: record.name, block: t.block, x: b.centerX, y: b.centerY, z: b.centerZ, radius: b.radius, glows: t.glows });
    }
    this.worldFires = fires;
    this.flames.setWorld(taken.map((t) => t.arrays));
    return true;
  }

  /**
   * The installed map's FIRES, in birth order — fire `k` the fire draw's
   * surface `1 + k` — for `Game`'s pull; empty on the menu and from a
   * `clear`.
   */
  get fires(): readonly WorldFire[] {
    return this.worldFires;
  }

  /** The casters to every shadow of ours, with the install's failure — or none, when the map has none of ours. */
  private handCasters(depth: WorldDepth | null, failed?: (reason: string) => void): void {
    this.shadows.setCasters(depth, failed);
    this.lamps.setCasters(depth, this.shadows.slots, failed);
  }

  /**
   * How many surfaces our main pass draws — the palette among them — how
   * many clusters and material groups they were cut into, and how many
   * draws our side issued last frame.
   */
  get stats(): {
    taken: number;
    clusters: number;
    groups: number;
    drawn: number;
  } {
    const { surfaces, clusters, groups } = this.blocks.count;
    return {
      taken: surfaces,
      clusters,
      groups,
      drawn: this.blocks.drawn,
    };
  }

  /** The map is going: every surface, buffer and material of ours with it — its fires too — and the shadows' casters first. */
  clear(): void {
    this.handCasters(null);
    this.flames.clearWorld();
    // Ahead of the blocks, whose culls the bake's view and the mask's read.
    this.probes.setWorld(null);
    this.glow.setWorld(null);
    this.blocks.clear();
    this.field = null;
    this.reach = [];
    this.palette = new Set();
    this.casting = new Set();
    this.probing = new Set();
    this.whole = new Set();
    this.glowing = new Set();
    this.taken = [];
    this.takenGlass = [];
    this.worldFires = [];
    this.refusal = null;
    this.owner = null;
    this.failure = null;
  }

  dispose(): void {
    this.clear();
    this.removeFrame();
    this.removeRefused();
    this.blocks.dispose();
  }

  /**
   * The world cannot be drawn: said once an install — our draws stopped at
   * once (`WorldBlocks.stop`, safe inside a render: its buffers stay until
   * `clear`) — and handed to `Game.worldFailed` with the install's owner.
   * Nothing of a world with no owner can fail: none installed (the menu, a
   * build not yet installed) — and a failure told for a world since replaced
   * is dropped
   * (`failFor`, and each pass's own generation).
   */
  private fail(reason: string): void {
    const owner = this.owner;
    if (this.failure !== null || owner === null) return;
    this.failure = reason;
    this.blocks.stop();
    this.worldFailed(reason, owner);
  }

  /**
   * The install `owner`'s failure, as a pass of ours tells it (the failure
   * `install` hands over with each world): `fail`, unless the world in hand
   * is another install's — a failure that lands for a map already gone is no
   * failure of the next one.
   */
  private failFor(owner: WorldOwner, reason: string): void {
    if (owner === this.owner) this.fail(reason);
  }

  /** `WorldBlocks.onFailed`: surfaces our side will never draw — and Babylon has no mesh of. */
  private readonly failed = (surfaces: readonly number[]): void => {
    this.fail(`${surfaces.length} surface${surfaces.length === 1 ? "" : "s"} our renderer cannot draw`);
  };

  /** `WorldBlocks.onPaletteFailed`: a main-pass palette pipeline failed. */
  private readonly mainPaletteFailed = (): void => {
    this.fail("a main-pass pipeline of the emissive palette failed");
  };

  /** `Renderer.onRefused`: the main pass is not what our pipelines were built for. */
  private readonly refused = (): void => {
    this.fail("the main pass was refused, so nothing of ours can draw in it");
  };

  /** Once a frame as the main pass begins: a material rewritten by its owner is copied again. */
  private readonly frame = (): void => {
    if (this.mats.materialEpoch !== this.epoch) {
      this.epoch = this.mats.materialEpoch;
      this.blocks.writeMaterials();
    }
  };
}

/** `takeGlass`'s scratch for a surface's world matrix, copied out at once. */
const GLASS_WORLD = new Matrix();
/** The placement kinds whose small parts are dropped far off. */
const SMALL_PART_KINDS: ReadonlySet<string> = new Set(CONFIG.graphics.culling.parts.kinds);

/** Whether a surface or a part is in the shadow maps and in no picture (`metadata.shadowOnly`). */
function onlyCasts(metadata: object | null | undefined): boolean {
  return (metadata as { shadowOnly?: boolean } | null | undefined)?.shadowOnly === true;
}
