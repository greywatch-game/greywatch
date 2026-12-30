/**
 * surfaceKinds.ts — What a paint colour is a paint colour OF: plaster, timber,
 * stone. The world is built from named colours and a merge keeps nothing of a
 * wall but its colour, so the colour is what says which hand-painted marks lie
 * on it.
 * Owns: the kinds (`SURFACE_KINDS`, whose order is the shader's), which colour
 * is which (`KIND_OF`), and `surfaceKindOf`; and what a coat has BEHIND it where it has
 * broken away (`BACKINGS`, `backingOf`), which is the building's and so the colour's too.
 * Invariants: `none` is first and is 0, what an unlisted colour gets: a surface
 * nobody has classed keeps its flat fill, so a new colour is never wrong, only
 * plain. A colour has ONE kind on every map; two materials that share a hex
 * share its marks, and a builder that wants them apart gives one a hex of its
 * own.
 * Never: reads a builder; decides how a kind looks (`paintTiles.ts` paints it,
 * `CONFIG.graphics.paintwork` says how strongly).
 * Contract: `docs/rendering.md`, "The paintwork".
 */

/** Every kind, in the order the shader's table and the tiles' layers are in. */
export const SURFACE_KINDS = [
  "none",
  "plaster",
  "timber",
  "stone",
  "brick",
  "concrete",
  "mud",
  "metal",
  "thatch",
  "tile",
  "bark",
  // What a soldier wears and carries: no world colour is one of these, and a
  // part says its own (`SoldierModel`'s `KIT_SURFACES`, `ViewSegment.surface`).
  "cloth",
  "canvas",
  "leather",
  "gunmetal",
  "polymer",
  // Last, out of the world's own: a tile's seed is its place in this list
  // (`paintTiles`), so one put in among them repaints every kind after it.
  "clay",
  "slate",
  // A gun's stock, which a finish says of furniture that is modelled for polymer
  // (`entities/finishes.ts`): `timber` is a building's, its grain a hand apart.
  "gunstock",
  // A vehicle's (`vehicleRig.ts`' `HullPaint`), whose marks are a hand long where a
  // gun's are a hair: painted plate, which alone is camouflaged (`celSurface`'s
  // `camouflaged`), bare or burnt steel, and what is rubber.
  "armour",
  "steel",
  "rubber",
] as const;

export type SurfaceKind = (typeof SURFACE_KINDS)[number];

/** The kinds that carry marks: every one but `none`. */
export type PaintedKind = Exclude<SurfaceKind, "none">;

/** A kind's place in `SURFACE_KINDS`: what a vertex or a palette slot carries. */
export function surfaceIndex(kind: SurfaceKind): number {
  return SURFACE_KINDS.indexOf(kind);
}

const LISTS: Partial<Record<PaintedKind, readonly string[]>> = {
  // Render, limewash, stucco and shikkui; Sarab's five house washes.
  plaster: [
    "#6b6459", "#6e6a5e", "#77705f", "#7f8474", "#b3aa97", "#a39478",
    "#b6a68f", "#a59c8c", "#9a8f7d", "#c2b8a6", "#b6a98f", "#b6a990",
  ],
  // Beams, planks, weatherboard, cedar and hinoki, stained and tarred.
  timber: [
    "#453b31", "#4a4034", "#4a3a2c", "#6a583d", "#7d776a", "#2f2620", "#5c4332",
    "#6d5440", "#8a7048", "#2a2723", "#6e2f28", "#86693a", "#4c5f51", "#455a68", "#9a9b94",
  ],
  stone: [
    "#5a5f5c", "#4f574c", "#3d423f", "#3e4440", "#5f6461", "#726c61", "#3f444b", "#5d616a",
    "#565d59", "#474e4a", "#7a7f7c", "#7a766d", "#56534d", "#5d5a4e", "#5f5a51", "#57534a", "#555a49",
  ],
  brick: ["#6b463a", "#5b4038", "#46332d"],
  concrete: ["#57564f", "#3a3936", "#4a4d54"],
  // Mud brick and the mud render over it, which breaks away from it (`wgsl/celWall.ts`).
  mud: ["#8d7757", "#6d5b41", "#7b6a51"],
  // Earth that is one thing right through: a kura's wall, a rammed garden wall, laterite.
  clay: ["#8f7552", "#5e4a37"],
  metal: ["#77756a", "#7c3128", "#8b9296", "#8a4a24", "#4a4f54", "#2f3338", "#262a33", "#3f4b52", "#6d4130", "#5d4a3c", "#3f6055", "#6f5b3a", "#33413b", "#b6a98e"],
  thatch: ["#5c5340", "#74673f", "#6a5a3f", "#4d412d", "#7f7862"],
  // A roof laid flat, slate on slate (`wgsl/celWall.ts`).
  slate: ["#33383a"],
  // Fired tile and flags, each modelled.
  tile: ["#35332f", "#4a4744", "#4a4c46", "#5b4536", "#2c2d2f"],
  bark: ["#5b5443", "#4a4238", "#6b6553", "#3b2d26", "#6d5c44", "#3c3730"],
};

const KIND_OF: ReadonlyMap<string, number> = new Map(
  (Object.entries(LISTS) as [PaintedKind, readonly string[]][]).flatMap(([kind, hexes]) =>
    hexes.map((hex) => [hex, SURFACE_KINDS.indexOf(kind)] as const),
  ),
);

/**
 * What a wall is BUILT of, in the order of the shader's table (`wgsl/celWall.ts`,
 * `CONFIG.graphics.wallRelief.backs`): what shows where its coat has gone, and on a wall of
 * bare STONE the whole face of it. `none` is every colour that is neither.
 */
export const BACKINGS = ["none", "mudBrick", "brick", "lath", "bamboo", "rubble", "drystone", "block", "rebar", "breeze"] as const;

/** What a palette slot's word is made of: the kind, and this many times the backing. */
export const BACKING_STEP = 64;

export type Backing = Exclude<(typeof BACKINGS)[number], "none">;

/**
 * Every colour that is a COAT, by what it covers, and every stone laid FLAT, by how. A coat left
 * out never breaks. A stone is left out where its builder models the joints, or where it is
 * the dark core behind stones that are modelled: `DARK_STONE` is both.
 */
const BEHIND: Record<Backing, readonly string[]> = {
  // Mud render, and Sarab's limewashes over it.
  mudBrick: [...LISTS.mud!, "#b6a68f", "#a59c8c", "#9a8f7d", "#c2b8a6", "#b6a98f"],
  // The city's render and the manor's stucco.
  brick: ["#6e6a5e", "#7f8474"],
  // Lime plaster in a timber frame.
  lath: ["#6b6459"],
  // Shikkui, over earth on split bamboo.
  bamboo: ["#b3aa97", "#a39478"],
  // The chapel's limewash; and its walls, the mill's, the smithy's, the tavern's.
  rubble: ["#77705f", "#5a5f5c"],
  // Field walls, with no mortar in them.
  drystone: ["#4f574c"],
  // The gatehouse and the smelter, squared and big.
  block: ["#3e4440", "#3f444b"],
  // Poured concrete, and the bars it was poured round.
  rebar: ["#57564f"],
  // Cement render over concrete block: Sarab's flats and its fuel stations.
  breeze: ["#b6a990"],
};

const BACKING_OF: ReadonlyMap<string, number> = new Map(
  (Object.entries(BEHIND) as [Backing, readonly string[]][]).flatMap(([backing, hexes]) =>
    hexes.map((hex) => [hex, BACKINGS.indexOf(backing)] as const),
  ),
);

/** What is behind a colour's coat, as an index into `BACKINGS`; 0 for what is no coat. */
export function backingOf(hex: string): number {
  return BACKING_OF.get(hex.toLowerCase()) ?? 0;
}

/** A colour's kind, as an index into `SURFACE_KINDS`; 0 for one nobody has classed. */
export function surfaceKindOf(hex: string): number {
  return KIND_OF.get(hex.toLowerCase()) ?? 0;
}
