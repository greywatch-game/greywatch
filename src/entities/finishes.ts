/**
 * finishes.ts — What a weapon is FINISHED in: sixteen schemes, every one of
 * them on every gun, as a type and as what each of the viewmodel's merged
 * colour groups is a coat of.
 * Owns: the finish table and `applyFinish`, the one place a built weapon's
 * materials are rewritten. Holds no state and no geometry — which weapon is
 * carried is Game's, which finish is on it is Game's, and the segments are
 * the model builders' (`ViewSegment`s, each drawn with its material's recipe,
 * so a repaint is a material write and nothing else).
 *
 * The third sibling of `weapons.ts` and `sights.ts`, and split from both for
 * the reason they are split from each other: a weapon decides what the round
 * does, an optic decides what you can see when you send it, and a finish
 * decides NOTHING. It is the only one of the three that is purely cosmetic,
 * which is what lets it be a client-side preference that never reaches the
 * wire, the bots, or the authority — a remote body is drawn by
 * `SoldierModel`, which has never heard of any of this.
 *
 * Invariants:
 * - **`standard` is the built state, not a repaint of it.** Its four colours
 *   are `weaponKit`'s own `BODY`/`POLYMER`/`METAL`/`RUBBER` and its metal
 *   carries the same `spec.rifle` that `WeaponBuild.collect` hands out, so
 *   selecting it puts a weapon back to exactly what came off the builder.
 *   Changing a constant there changes the default here, which is the point of
 *   referencing them rather than writing the hexes out twice.
 * - **Every scheme is on every weapon, and the TABLE is therefore the whole
 *   of the list.** There is no ownership field on a finish and no derived
 *   per-weapon list to fall out of step with one: `FINISH_IDS` is what the
 *   kit screen draws and what `finishFor` validates against, so a scheme
 *   written here is on every gun the moment it is written and cannot be
 *   on four of them by omission. What is still PER WEAPON is the MEMORY —
 *   `prefs.readFinish`/`writeFinish` keep one key each, so every gun is
 *   picked up in the colours it was last left in.
 * - **Every one of them is a finish a real gun wears**, and that is the test a
 *   new one owes: a coat, a plate, a dye or a wood somebody could ask a
 *   gunsmith for by name. It is stated DARKER than the thing's own swatch, since
 *   a colour group is a big flat plate under a bright key and a mid-tone is most
 *   of the way to white on it.
 * - **The table's ORDER is the screen's**, because the kit screen draws all
 *   sixteen at once as a grid eight across: the first row is what a weapon is
 *   issued and carried in, dull to satin, and the second is what one is shown
 *   off in — wood, dye and polish.
 * - **A blurb describes the PAINT and never the gun under it.** Sixteen
 *   schemes across the primaries is a hundred-odd combinations, so a line
 *   claiming the
 *   weapon is semi-automatic, or heavy, or the only matte thing in the kit is
 *   a line that is wrong on most of them. Write what the finish is and what
 *   it costs to be seen in; the weapon's own copy is `LoadoutScreen`'s.
 * - **The BRASS group is never repainted**, and a finish has no key for it.
 *   The LMG's exposed belt is the one part of a weapon that is not part of the
 *   weapon — it is the ammunition — so it stays cartridge-coloured under
 *   every scheme, which is also what keeps `gilt`'s gold plate reading as
 *   plate rather than as more belt.
 * - **Gloss is a LADDER with five rungs and no finish may invent a sixth**:
 *   matte (no `spec` at all), `spec.rifleSatin`, `spec.rifle`,
 *   `spec.rifleChrome` and `spec.riflePlate`. Two finishes that claim the same
 *   gloss have to genuinely have it, or the vocabulary stops meaning anything.
 *   **The top two are MIRRORS and they are two different things**: `rifleChrome`
 *   is a POLISH over a colour, which is a lacquer's and wants a DARK one under
 *   it, and `riflePlate` is BARE METAL, whose colour is in what it hands back.
 *   A pale colour on the polish washes out to white paper and gold to lemon
 *   paint. See `docs/rendering.md`.
 * - **A finish may say what a group is MADE of** (`marks`) as well as its
 *   colour, because the parts are modelled once and marked as polymer: a wooden
 *   stock says `gunstock` and gets its grain. And it may say what is UNDER the
 *   coat (`bare`), for one whose worn edges are darker than it is.
 * - The OPTIC is out of scope by construction rather than by a check: the
 *   parts a finish can reach are `WeaponParts.finish`, which the builder takes
 *   before any sight is built. A scope bolted to a chrome carbine stays black,
 *   the way a scope bolted to a chrome carbine does.
 *
 * The sidearm has no finishes. It is not offered on the kit screen, so there
 * is nowhere to pick one, and a pistol that turned gold because the LMG did
 * would be the loadout deciding something about a slot it was not asked about.
 */
import { CONFIG } from "../config";
import type { CelMaterialFactory, FinishSpec } from "../shaders/CelShader";
import {
  BODY,
  METAL,
  POLYMER,
  RUBBER,
  type FinishGroup,
  type FinishPart,
} from "./weaponKit";

/** One colour group's paint: the colour, and what it is a coat of. */
interface Paint extends FinishSpec {
  color: string;
}

/** A scheme: what it is called, what it is for, and what it paints. */
interface FinishDef {
  name: string;
  /** One line, in the player's terms. Copy, not configuration. */
  blurb: string;
  /**
   * Per group. A group left out keeps whatever the builder painted it, which
   * is how `brass` — the LMG's belt, which has no key here — stays brass.
   */
  groups: Partial<Record<FinishGroup, Paint>>;
}

const SPEC = CONFIG.graphics.spec;

/**
 * Every finish there is. Fifteen schemes plus the one every gun ships in, and
 * every one of them is offered on every one of them: a scheme is a reason
 * to look at a weapon rather than a reason to carry one, and a palette a
 * player can see but not have is a palette that advertises another gun.
 *
 * `satisfies` rather than an annotation, so `FinishId` is the union of these
 * keys and a screen cannot ask for a scheme that is not in here.
 */
const FINISHES = {
  // --- in service: dull to satin, a weapon that is carried for a living ---

  /**
   * What comes off the builder: `weaponKit`'s own constants, with the tight
   * cold glint on the fittings and everything else matte. Referenced rather
   * than written out — see the header.
   */
  standard: {
    name: "Standard",
    blurb:
      "Issue finish: a grey-black receiver over dark polymer, with the rails and small fittings left in the white to catch the light.",
    groups: {
      body: { color: BODY },
      polymer: { color: POLYMER },
      metal: { color: METAL, spec: SPEC.rifle },
      rubber: { color: RUBBER },
    },
  },
  coyote: {
    name: "Coyote",
    blurb:
      "Desert issue — flat dark earth under a sand-coloured stock, with every fitting rubbed back so nothing on the weapon can catch the sun and give the position away.",
    groups: {
      body: { color: "#4c4335" },
      polymer: { color: "#a08356" },
      metal: { color: "#6b6152", spec: SPEC.rifleSatin },
      rubber: { color: "#2a241b" },
    },
  },
  loam: {
    name: "Loam",
    blurb:
      "Olive drab and rubbed earth, dulled everywhere a highlight could travel. Matte throughout, and the whole of it is subtraction: there is nothing left on the weapon that could announce it.",
    groups: {
      body: { color: "#414a2e" },
      polymer: { color: "#2a2f1e" },
      metal: { color: "#4f5844" },
      rubber: { color: "#1a1d12" },
    },
  },
  winter: {
    name: "Winter",
    blurb:
      "White distemper brushed over everything for the snow and never meant to last. Every edge a hand has been at is back to dark metal, and nothing on it shines.",
    groups: {
      body: { color: "#9e9d97", bare: 0.13 },
      polymer: { color: "#8a8983", bare: 0.13 },
      // The fittings are what is handled most: grey, with the coat all but gone.
      metal: { color: "#5d5f5f", bare: 0.13 },
      rubber: { color: "#232425" },
    },
  },
  parkerized: {
    name: "Parkerized",
    blurb:
      "Phosphate over bead-blasted steel, the grey-green of an old service arm out of the grease. It drinks light, holds oil and has never once been called handsome.",
    groups: {
      body: { color: "#434744" },
      polymer: { color: "#26282a" },
      metal: { color: "#545a56" },
      rubber: { color: "#17181a" },
    },
  },
  tungsten: {
    name: "Tungsten",
    blurb:
      "One baked ceramic coat over the whole weapon, a warm dark grey with a low sheen. It is what a careful owner has done, and it hides everything but the shape.",
    groups: {
      body: { color: "#413f3c", spec: SPEC.rifleSatin },
      polymer: { color: "#363433", spec: SPEC.rifleSatin },
      metal: { color: "#54514d", spec: SPEC.rifleSatin },
      rubber: { color: "#1c1b1b" },
    },
  },
  bronze: {
    name: "Burnt Bronze",
    blurb:
      "A baked brown-bronze coat on the metal over plain black furniture. Dull in shade, and warm along every edge as soon as there is a sun on it.",
    groups: {
      body: { color: "#463a30", spec: SPEC.rifleSatin },
      polymer: { color: "#1c1d20" },
      metal: { color: "#5a493a", spec: SPEC.rifle },
      rubber: { color: "#121315" },
    },
  },
  stainless: {
    name: "Stainless",
    blurb:
      "Bare stainless steel, brushed rather than polished, on matte black furniture. There is no coat on it to wear off, so it looks the same in ten years.",
    groups: {
      body: { color: "#4a4d51", spec: SPEC.rifle },
      polymer: { color: "#1b1d20" },
      metal: { color: "#606367", spec: SPEC.rifle },
      rubber: { color: "#121315" },
    },
  },

  // --- in the case: wood, dye and polish, a weapon somebody is proud of ---

  blued: {
    name: "Blued Steel",
    blurb:
      "Deep polished blue over oiled walnut, the finish a good rifle left the factory in for a hundred years. The steel is black until the light finds it.",
    groups: {
      body: { color: "#22262f", spec: SPEC.riflePlate },
      polymer: { color: "#38281d", spec: SPEC.rifleSatin, marks: "gunstock" },
      metal: { color: "#303846", spec: SPEC.riflePlate },
      rubber: { color: "#16110e" },
    },
  },
  rosewood: {
    name: "Rosewood",
    blurb:
      "Dark red hardwood under coat after coat of clear lacquer, on satin black steel. The grain is the only decoration on it and it needs no other.",
    groups: {
      body: { color: "#1d1d20", spec: SPEC.rifle },
      polymer: { color: "#2d1813", spec: SPEC.rifleChrome, marks: "gunstock" },
      metal: { color: "#33343a", spec: SPEC.rifle },
      rubber: { color: "#120c0b" },
    },
  },
  plum: {
    name: "Plum",
    blurb:
      "The purple-brown furniture of a late Soviet rifle, moulded in one colour right through, on steel painted black. Half of them were never meant to match.",
    groups: {
      body: { color: "#1f2023", spec: SPEC.rifleSatin },
      polymer: { color: "#2f2026", spec: SPEC.rifle },
      metal: { color: "#3a3b40", spec: SPEC.rifle },
      rubber: { color: "#150f12" },
    },
  },
  voltage: {
    name: "Voltage",
    blurb:
      "Black anodising with every rail, pin and fitting struck in electric cyan. It looks like something that ought to be humming.",
    groups: {
      body: { color: "#16202a" },
      polymer: { color: "#1c3a44" },
      metal: { color: "#35d0e0", spec: SPEC.rifleChrome },
      rubber: { color: "#0c1014" },
    },
  },
  competition: {
    name: "Competition",
    blurb:
      "A match gun: satin black from end to end, with the rail and the small parts anodised red so a range officer can see them from the next bay.",
    groups: {
      body: { color: "#1c1d21", spec: SPEC.rifleSatin },
      polymer: { color: "#17181b" },
      metal: { color: "#8f181c", spec: SPEC.riflePlate },
      rubber: { color: "#0d0e10" },
    },
  },
  obsidian: {
    name: "Obsidian",
    blurb:
      "Black on black, lacquered until it behaves like glass. In the dark the only thing that shows is the edge the light runs along, and the outline it is drawn in.",
    groups: {
      body: { color: "#16171b", spec: SPEC.rifleChrome },
      polymer: { color: "#0e0f12" },
      metal: { color: "#24262c", spec: SPEC.rifleChrome },
      rubber: { color: "#08090b" },
    },
  },
  gilt: {
    name: "Black & Gold",
    blurb:
      "Polished black, with gold plate on the fittings and nowhere else. A presentation piece, and somebody has loaded it.",
    groups: {
      body: { color: "#17171a", spec: SPEC.rifleChrome },
      polymer: { color: "#101012", spec: SPEC.rifleSatin },
      metal: { color: "#dc9643", spec: SPEC.riflePlate },
      rubber: { color: "#0a0a0b" },
    },
  },
  nickel: {
    name: "Nickel",
    blurb:
      "Bright nickel plate on black furniture. It is a mirror, so it is as dark as the room you are standing in, until you turn it.",
    groups: {
      body: { color: "#b9b6ae", spec: SPEC.riflePlate },
      polymer: { color: "#17181b", spec: SPEC.rifleSatin },
      metal: { color: "#cdcac2", spec: SPEC.riflePlate },
      rubber: { color: "#0d0e10" },
    },
  },
} satisfies Record<string, FinishDef>;

/** A finish. Derived from the table, so the table is the only declaration. */
export type FinishId = keyof typeof FINISHES;

/**
 * One entry, as the INTERFACE rather than as its own literal type.
 *
 * `satisfies` is what makes `FinishId` the union of the table's keys, and the
 * price of it is that each entry keeps the exact shape it was written in — so
 * `groups` on a finish that says nothing about `brass` has no such key to
 * index at all, and a lookup by `FinishGroup` does not compile. Everything
 * here reads the table through this, which widens each entry back to the
 * declared shape without giving up the keys.
 */
function def(id: FinishId): FinishDef {
  return FINISHES[id];
}

/**
 * Every finish there is, in table order — which is what every weapon is
 * offered and the order the kit screen's grid is drawn in. There is no
 * per-weapon list beside this one; see the header.
 */
export const FINISH_IDS = Object.keys(FINISHES) as FinishId[];

/** The scheme every weapon ships in, and the fallback for anything unknown. */
export const DEFAULT_FINISH: FinishId = "standard";

/**
 * What a remembered finish that is no longer in the table is worn as: the one
 * that took its place, so a gun left in one is not found stripped to the
 * standard. An id leaves the table by getting a row here.
 */
const REPLACED: ReadonlyMap<string, FinishId> = new Map<string, FinishId>([
  ["quicksilver", "nickel"],
  ["bullion", "gilt"],
  ["oxblood", "rosewood"],
  ["frostbite", "stainless"],
  ["verdigris", "bronze"],
  ["nightshade", "plum"],
  ["hazard", "competition"],
  ["ironclad", "tungsten"],
  ["signal", "parkerized"],
  ["whitewash", "winter"],
]);

function isFinishId(value: string): value is FinishId {
  return Object.prototype.hasOwnProperty.call(FINISHES, value);
}

export function finishName(id: FinishId): string {
  return def(id).name;
}

export function finishBlurb(id: FinishId): string {
  return def(id).blurb;
}

/**
 * The three colours a finish is recognised by, front to back: furniture,
 * receiver, fittings. What the kit screen paints its swatch from — and the
 * swatch is now the whole of the button, so this is what a finish SAYS rather
 * than a hint beside its name.
 *
 * The order is the eye's rather than the table's — a weapon is mostly stock
 * and receiver, and the fittings are the accent.
 */
export function finishSwatch(id: FinishId): [string, string, string] {
  const g = def(id).groups;
  return [
    g.polymer?.color ?? POLYMER,
    g.body?.color ?? BODY,
    g.metal?.color ?? METAL,
  ];
}

/**
 * The finish to actually wear, given what was asked for.
 *
 * Every scheme is offered on every gun, so there is no weapon in the question:
 * this is the table's own membership test, and `REPLACED`'s for one that has
 * left it. The ids are remembered per weapon in `localStorage`, and a store the
 * player can edit can hold anything at all; whatever fits neither falls back to
 * the standard.
 */
export function finishFor(id: string): FinishId {
  return isFinishId(id) ? id : (REPLACED.get(id) ?? DEFAULT_FINISH);
}

/**
 * Repaints a built weapon's colour groups.
 *
 * Materials are the factory's shared, cached ones, so this is a handful of
 * pointer writes and nothing is allocated per weapon — the first weapon to ask
 * for a colour mints it, and every later ask is a map lookup. A group the
 * finish says nothing about is left exactly as the builder painted it, which
 * is what keeps the LMG's brass belt out of this.
 *
 * The ink is not re-derived and does not need to be: the viewmodel is the one
 * thing in the game that outlines itself BLACK by hand rather than tinting the
 * line from the surface's own colour (see `ViewModel`'s constructor), so there
 * is no derived tint of its to go stale when the surface changes underneath it.
 */
export function applyFinish(
  mats: CelMaterialFactory,
  parts: readonly FinishPart[],
  id: FinishId,
): void {
  const groups = def(id).groups;
  for (const part of parts) {
    const paint = groups[part.group];
    if (!paint) continue;
    part.mesh.material = mats.getFinish(paint.color, paint);
  }
}
