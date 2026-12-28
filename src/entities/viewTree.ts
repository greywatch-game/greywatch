/**
 * viewTree.ts — the player's own viewmodel as JOINTS (`BABYLON_EXIT.md`
 * X4.3b): the tree every rig, optic, arm, fist, flash and the kit card hangs
 * from, the SEGMENTS drawn off it — every one of them our renderer's since
 * X4.3d — and the render cache its readers answer from.
 * Owns: `ViewSegment` (a viewmodel surface as plain data: a `Part` with the
 * two flags a mesh carried that the frame reads, and its ROLE — opaque, an
 * optic's glass, or the kit card), `ViewGlass` (a glass's look as plain data:
 * its emissive colour and its alpha, where a `StandardMaterial` of its own
 * stood until the owner's decision of 2026-11-01) and the adapters that make one
 * (`toSegment`, `segmentOf`) and measure one (`segmentBounds`); `ViewTree` —
 * the `JointTree` (`rigJoints.ts`; PRIVATE, because its `compute` would
 * rewrite worlds the cache does not know were rewritten), whose root stands
 * for the CAMERA; every viewmodel surface and the joint it is drawn at
 * (`ViewMesh`); the order each joint's children were hung in (what
 * `getChildMeshes` walked); and the per-frame evaluation (`draw`, its walk
 * of the switches private) — the surfaces it found handed to our renderer
 * (`evaluated`, read by `Game.drawView`).
 * Invariants:
 * - **The joint list is the node list, in the order the nodes were made**:
 *   every `TransformNode` the viewmodel used to make is a joint made at the
 *   same moment (`joint`), so a reader that digests the tree by order —
 *   `kit:hash --models`, the oracle — reads the same sequence (`jointList`). A
 *   SURFACE is a joint too (`hang`): a leaf whose local is the surface's own,
 *   composed once at `seal` — or, for one other surfaces hang off (the fist's
 *   frag, the bottle's body, neck and cloth) or one whose own transform moves
 *   (the kit card), a joint whose channels the surface's were copied into at
 *   `seal` and which is written from then on. **The surfaces are listed in the
 *   order they were MADE** (`meshes`), which is the order Babylon's scene held
 *   the meshes they were — and so the order its cull offered them and its
 *   queue dispatched them: a segment's place in it is its `slot` (numbered by
 *   `Game`), the tie-break `Game.drawView` sorts on. **`evaluated` is NOT in
 *   that order** — it follows the walk of the joints (`syncSwitches`), which
 *   differs where an arm's joint was made before the other arm's segments
 *   (X4.3c's review) — so nothing may take its order for Babylon's.
 * - **Every viewmodel joint has one shape** (`viewJoint`, the moment it is
 *   made), so the compose that a rig and a hull also run meets two hidden
 *   classes, not one per order the fields arrived in.
 * - **Our renderer draws every surface and none is a mesh**
 *   (X4.3c the opaque ones; X4.3d the two BLENDED ones, an optic's glass and
 *   the kit card — `ViewSegment.role`): a `ViewSegment` is the arrays, the
 *   transform, the material and the metadata the mesh was made of —
 *   `drawnMesh`'s inputs while there was one (`world/parts.ts`, deleted at
 *   `BABYLON_EXIT.md` X6.1g) — and the two flags the frame reads,
 *   `isVisible` and its builder's own switch. A glass and the card carry NO
 *   material: the glass's look is `ViewSegment.glass` (`ViewGlass`), the
 *   card's is its canvas (`ViewModel.kitCard`), so no Babylon material is
 *   made for either.
 * - **`draw` EVALUATES exactly the set Babylon's render evaluated** — every
 *   surface whose joint chain is switched on and whose own `isVisible` is set,
 *   whatever its role — through the `RenderCache` as `_evaluateActiveMeshes`
 *   computed it, at the provisional id the cache SETTLES at the render's
 *   evaluation id when the render id tells its evaluation
 *   (`RenderId.onEvaluated`, `core/renderId.ts`: where Babylon's render
 *   evaluated, once the id has moved): so the stamps Babylon's own
 *   evaluation left are the ones the next frame's readers meet, and narrowing
 *   the set (to one role, say), or settling at another id, would move the
 *   next frame's `muzzleWorld` and `throwHandWorld` — two command inputs
 *   (X4.3b's review). A segment's matrix is its joint's world as the
 *   evaluation left it, read by `Game.drawView` straight after. The walk from
 *   the root never enters a switched-off subtree.
 * - **The render id is OURS** (`RenderId`, `BABYLON_EXIT.md` X5.4b), handed
 *   in: a counter with Babylon's meaning, moved where `scene.render` moved
 *   Babylon's — by our frame since X5.4f (`core/SceneFrame.ts`). This file names neither Babylon's id nor its scene.
 * - **The readers answer Babylon's answers** (`read`, `world`): the render-id
 *   cache, never a fresh compose — two of them are command inputs. See
 *   `RenderCache`. A script that wants a joint's world composes its own copy
 *   (`VERIFYING.md`): `read` from outside the frame re-stamps the cache.
 * - What `seal` composes at build is each fixed surface's local. Nothing
 *   else: until the first `draw` every surface's own flags and channels are
 *   what its builder left, which is what `kit:hash` records.
 * Never: make or parent a mesh, compose a joint outside the cache, or read a
 * node's matrix (the camera's world is read through the root).
 */
import type { RenderId } from "../core/renderId";
import type { GeometryBuffer } from "../geometry/buffer";
import { Quaternion, Vector3 } from "../math";
import { Part } from "../world/parts";
import type { SurfaceKind } from "../world/surfaceKinds";
import { fixLocal, Joint, JointTree, RenderCache, viewJoint } from "./rigJoints";

/**
 * How a segment is drawn (`render/ViewDraw.ts`): `"opaque"`, the weapon's cel
 * and unlit parts in Babylon's group-1 order (X4.3c); `"glass"`, an optic's
 * lens, BLENDED over them, back to front, in a material of its own (X4.3d);
 * `"card"`, the kit screen's backdrop, first of all three (X4.3d).
 */
export type ViewRole = "opaque" | "glass" | "card";

/**
 * An optic's GLASS as our renderer draws it: what its unlit
 * `StandardMaterial` held — the emissive colour (as `Color3.FromHexString`
 * computed it, each channel the hex byte over 255) and the alpha — and nothing
 * else, since nothing else of that material reached the pixel. Plain data,
 * since the owner's decision of 2026-11-01: no Babylon material is made for a
 * glass.
 */
export interface ViewGlass {
  readonly emissive: { readonly r: number; readonly g: number; readonly b: number };
  readonly alpha: number;
}

/**
 * One surface of the viewmodel, drawn by OUR renderer (`render/ViewDraw.ts`,
 * `BABYLON_EXIT.md` X4.3c, X4.3d) — what a Babylon mesh was until then: a
 * `Part` (its arrays, its transform, its material, its metadata — exactly
 * `drawnMesh`'s inputs), with no parent once it is hung, the two flags of the
 * mesh the frame reads, and how it is drawn.
 */
export class ViewSegment extends Part {
  /** How it is drawn — see `ViewRole`. Set by its builder, before the kit is built. */
  role: ViewRole = "opaque";
  /** What it is made of, by the marks painted on it (`world/paintTiles.ts`). */
  surface: SurfaceKind = "none";
  /** Whether its `uvs` are metres on those marks, or it is laid by where its points are. */
  laid = false;
  /**
   * The joints it is SKINNED by, or null for a part that is stiff: a hand's
   * matrices (`handSkeleton.ts`' `poseHand`), rewritten in place every frame it
   * moves, its `uvs2` naming each vertex's two. Two segments of one arm share
   * one, and the arrays are shared by every arm of a side.
   */
  skin: Float32Array | null = null;
  /** A glass's look (role `"glass"`), set with the role; null for any other. */
  glass: ViewGlass | null = null;
  /** The mesh's `isVisible`: `ViewModel.applyMeshVisibility`'s, read by the evaluation. */
  isVisible = true;
  /**
   * Its OWN switch as its builder left it — the mesh's `isEnabled(false)`,
   * which `kit:hash` records. The frame reads the joint chain's.
   */
  enabled = true;
}

/**
 * A part as the segment `drawnMesh` would have made a mesh of: its arrays,
 * transform, material and metadata carried over — `dress`'s copy — and a
 * part that still has a parent refused, as `drawnMesh` refused one.
 */
export function toSegment(part: Part): ViewSegment {
  if (part.parent) throw new Error(`toSegment: "${part.name}" still has a parent — detach or bake it first`);
  const s = new ViewSegment(part.name, part.geometry);
  s.position.copyFrom(part.position);
  s.rotation.copyFrom(part.rotation);
  s.scaling.copyFrom(part.scaling);
  const q = part.rotationQuaternion;
  if (q) s.rotationQuaternion = new Quaternion(q.x, q.y, q.z, q.w);
  s.material = part.material;
  if (part.metadata) s.metadata = part.metadata;
  return s;
}

/** A bare buffer as a segment at identity — what `drawnMesh(name, buffer)` made. */
export function segmentOf(name: string, buffer: GeometryBuffer): ViewSegment {
  return new ViewSegment(name, buffer);
}

/**
 * A segment's LOCAL bounds as Babylon's mesh held them
 * (`extractMinAndMax` over the positions it was handed, comparison for
 * comparison from `Number.MAX_VALUE`) — what `getBoundingInfo().boundingBox`
 * answered of the mesh, which the reload's magazine pivots, the bloom's fade
 * and a glass's place in the back-to-front order are measured off.
 */
export function segmentBounds(s: ViewSegment): { minimum: Vector3; maximum: Vector3 } {
  const p = s.geometry.positions;
  const min = new Vector3(Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE);
  const max = new Vector3(-Number.MAX_VALUE, -Number.MAX_VALUE, -Number.MAX_VALUE);
  for (let i = 0; i + 2 < p.length; i += 3) {
    const x = p[i];
    const y = p[i + 1];
    const z = p[i + 2];
    if (x < min.x) min.x = x;
    if (y < min.y) min.y = y;
    if (z < min.z) min.z = z;
    if (x > max.x) max.x = x;
    if (y > max.y) max.y = y;
    if (z > max.z) max.z = z;
  }
  return { minimum: min, maximum: max };
}

/** One surface the viewmodel draws, and the joint whose world it is drawn at. */
export interface ViewMesh {
  readonly segment: ViewSegment;
  /** The surface's OWN joint — see the header. */
  readonly joint: Joint;
  /** Whether its transform moves after the build (its joint is written) or is fixed at `seal`. */
  readonly moves: boolean;
  /** Its place in the kit our renderer draws (`Game` numbers them); -1 until then. */
  slot: number;
}

/** What the root reads: anything with a world matrix (the camera, or a stand-in). */
export interface ViewCamera {
  readonly name: string;
  getWorldMatrix(): { readonly m: ArrayLike<number> };
}

export class ViewTree {
  /** Private: see the header. A digest reads the list through `jointList`. */
  private readonly joints = new JointTree();
  readonly cache: RenderCache;
  /**
   * The camera's stand-in: a root held off its world — or null for a tree with
   * no camera, which only builds (a weapon built alone, as `kit:hash` builds
   * one) and is never drawn or read.
   */
  readonly root: Joint | null;
  /** Every surface, in the order it was hung — the order it was made. */
  readonly meshes: ViewMesh[] = [];
  /** The joints that stand for a surface, keyed back to it. */
  readonly meshOf = new Map<Joint, ViewSegment>();
  /**
   * The surfaces the last `draw` evaluated, in tree order — `evaluatedCount`
   * of them, of every role; the array is reused, so read it before the next
   * `draw`.
   */
  readonly evaluated: ViewMesh[] = [];
  evaluatedCount = 0;
  /** Each joint's children, in the order they were hung from it (null: the top level). */
  private readonly kids = new Map<Joint | null, Joint[]>();
  /** Each surface's entry, by its joint. */
  private readonly entryOf = new Map<Joint, ViewMesh>();
  private sealed = 0;
  /** The surfaces on after the last `syncSwitches`, and the list it swaps with. */
  private onList: ViewMesh[] = [];
  private spare: ViewMesh[] = [];

  constructor(
    renderId: RenderId,
    readonly camera: ViewCamera | null,
  ) {
    this.cache = new RenderCache(() => renderId.current);
    if (camera) {
      const root = this.add(camera.name, null);
      root.outside = () => camera.getWorldMatrix();
      // The top of `syncSwitches`' walk.
      this.childOf(null, root);
      this.root = root;
    } else {
      this.root = null;
    }
    // At the render's evaluation, once the id has moved to the one it
    // evaluated at — whether or not anything is drawn at all.
    renderId.onEvaluated(() => {
      this.cache.settle(renderId.current);
    });
  }

  /** Every joint, in the order made — what a digest of the tree reads (`kit:hash`). */
  get jointList(): readonly Joint[] {
    return this.joints.joints;
  }

  /** A joint where a `TransformNode` used to be made, hung from `parent` (none: a top-level joint). */
  joint(name: string, parent: Joint | null): Joint {
    const j = this.add(name, parent);
    this.childOf(parent, j);
    return j;
  }

  /**
   * Hangs a segment from `on` and returns its own joint. A segment whose part
   * tree has children (the bottle, `MolotovModel`) becomes a joint they hang
   * under, each unparented, in the order they were parented; `moves` says the
   * segment's own transform is written after the build.
   */
  hang(segment: ViewSegment, on: Joint, moves = false): Joint {
    const children = segment.children.filter((c): c is ViewSegment => c instanceof ViewSegment);
    const j = this.add(segment.name, on);
    this.childOf(on, j);
    this.meshOf.set(j, segment);
    // A segment switched off by its builder (the kit card) is switched by its
    // joint from now on.
    j.enabled = segment.enabled;
    const v: ViewMesh = {
      segment,
      joint: j,
      moves: moves || children.length > 0,
      slot: -1,
    };
    this.meshes.push(v);
    this.entryOf.set(j, v);
    segment.parent = null;
    for (const c of children) {
      c.parent = null;
      this.hang(c, j);
    }
    return j;
  }

  /**
   * The surfaces under `j`, as `getChildMeshes` walked them: its own children
   * in the order they were hung, and with `deep`, each one's descendants after
   * it.
   */
  meshesOn(j: Joint | null, deep = false, out: ViewSegment[] = []): ViewSegment[] {
    for (const c of this.kids.get(j) ?? []) {
      const surface = this.meshOf.get(c);
      if (surface) out.push(surface);
      if (deep) this.meshesOn(c, true, out);
    }
    return out;
  }

  /** The surface `j` stands for, or null for a node's joint. */
  meshFor(j: Joint): ViewSegment | null {
    return this.meshOf.get(j) ?? null;
  }

  /** Every surface, in the order hung — the kit our renderer draws, `ViewMesh.slot` its index. */
  segments(): ViewMesh[] {
    return this.meshes.slice();
  }

  /**
   * Takes every surface hung since the last call off its builder's hands: its
   * channels copied into its joint, and a fixed one's local composed once.
   * Run when the builds are done — `ViewModel`'s constructor, and the flash's.
   */
  seal(): void {
    for (; this.sealed < this.meshes.length; this.sealed++) {
      const v = this.meshes[this.sealed];
      const j = v.joint;
      const m = v.segment;
      j.position.copyFrom(m.position);
      j.rotation.copyFrom(m.rotation);
      j.scaling.copyFrom(m.scaling);
      const q = m.rotationQuaternion;
      if (q) j.quaternion = new Quaternion(q.x, q.y, q.z, q.w);
      if (!v.moves) fixLocal(j);
    }
  }

  /**
   * The surfaces whose joint chain is switched on, in the walk's order (`draw`'s
   * one caller): a walk from the root that never enters a switched-off
   * subtree, into the spare list, which then swaps with the last one — so a
   * frame allocates nothing.
   */
  private syncSwitches(): void {
    const next = this.spare;
    next.length = 0;
    const tops = this.kids.get(null);
    if (tops) for (const j of tops) if (j.enabled) this.walkOn(j, next);
    this.spare = this.onList;
    this.onList = next;
  }

  private walkOn(j: Joint, next: ViewMesh[]): void {
    const v = this.entryOf.get(j);
    if (v) next.push(v);
    const kids = this.kids.get(j);
    if (kids) for (const c of kids) if (c.enabled) this.walkOn(c, next);
  }

  /**
   * The frame's evaluation, immediately before the frame's render: every surface
   * the render took — on and visible — evaluated as Babylon evaluated it, and
   * listed in `evaluated` for our renderer, whatever its role.
   */
  draw(): void {
    this.syncSwitches();
    this.cache.beginEvaluation();
    const out = this.evaluated;
    let n = 0;
    for (const v of this.onList) {
      if (!v.segment.isVisible) continue;
      this.cache.evaluate(v.joint);
      out[n++] = v;
    }
    this.evaluatedCount = n;
  }

  /** `getAbsolutePosition`'s world for a joint: Babylon's render cache. */
  read(j: Joint) {
    return this.cache.read(j);
  }

  /** `getWorldMatrix` for a joint: Babylon's render cache. */
  world(j: Joint) {
    return this.cache.world(j);
  }

  /** A joint in the tree, given the viewmodel's one shape before anything else touches it. */
  private add(name: string, parent: Joint | null): Joint {
    return viewJoint(this.joints.add(name, parent));
  }

  private childOf(parent: Joint | null, child: Joint): void {
    const list = this.kids.get(parent);
    if (list) list.push(child);
    else this.kids.set(parent, [child]);
  }
}
