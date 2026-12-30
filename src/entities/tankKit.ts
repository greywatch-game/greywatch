/**
 * tankKit.ts — What a TANK is painted in, a side at a time.
 * Owns: `TankKit`, `TANK_KITS` and `tankPaints`.
 * Invariants: **hue and accent say whose it is; silhouette cannot**, a tank being
 * one shape whoever owns it. So everything on one that is not the accent keeps
 * to its side's own hue, warm against cold, and its camouflage is VALUES of that
 * (`CONFIG.graphics.paintwork.hull.camo`). The accent is `CONFIG.teams[].color`,
 * the friend/foe colour the deploy map, the flags and the killfeed share, and
 * nothing is painted over it. The rest are stated darker than their swatches: a
 * level face takes the whole sky.
 * Never: poses anything.
 */
import { CONFIG } from "../config";
import type { HullPaints } from "./vehicleRig";

export interface TankKit {
  /** Painted plate: most of the vehicle, and what is camouflaged. */
  readonly armor: string;
  /** The same paint on what was never camouflaged: wheels, hatches, brackets, hinges. */
  readonly fitting: string;
  /** Tyres, the track's pads, the flaps over it. */
  readonly rubber: string;
  /** Bare and rusting: the track's links, the tow cables. */
  readonly link: string;
  /** Blued or blacked: the machine gun, the muzzle, sights' hoods. */
  readonly gunmetal: string;
  /** What is behind a grille, a window or a muzzle: no light, so no marks. */
  readonly dark: string;
  /** Tarpaulin and the rolls in the baskets. */
  readonly canvas: string;
  /** A headlamp's glass, and a tail lamp's. Neither is lit: nothing on a hull is emissive. */
  readonly lens: string;
  readonly tail: string;
  readonly accent: string;
}

/**
 * One kit per SIDE, indexed by the VIEW and not by `Team` — see
 * `core/teamView.ts`, and `SoldierModel`'s `KITS`.
 */
export const TANK_KITS: readonly TankKit[] = [
  {
    armor: "#5c5a43",
    fitting: "#4d4b39",
    rubber: "#262523",
    link: "#4a4037",
    gunmetal: "#2c2b29",
    dark: "#141413",
    canvas: "#6a6248",
    lens: "#8b8a7d",
    tail: "#5b2620",
    accent: CONFIG.teams[0].color,
  },
  {
    armor: "#4a5057",
    fitting: "#3d4248",
    rubber: "#222427",
    link: "#403f40",
    gunmetal: "#282b2f",
    dark: "#121315",
    canvas: "#565d61",
    lens: "#82898c",
    tail: "#56262a",
    accent: CONFIG.teams[1].color,
  },
];

/** What each of a kit's colours is a coat of (`HullPaint`). */
export function tankPaints(kit: TankKit): HullPaints {
  return {
    armor: { hex: kit.armor, kind: "armour", worn: true },
    // Worn edges are the plate's alone: a bolt or a rail is all edge, and would be all wear.
    fitting: { hex: kit.fitting, kind: "steel" },
    rubber: { hex: kit.rubber, kind: "rubber" },
    link: { hex: kit.link, kind: "steel" },
    gunmetal: { hex: kit.gunmetal, kind: "steel" },
    dark: kit.dark,
    canvas: { hex: kit.canvas, kind: "cloth" },
    lens: kit.lens,
    tail: kit.tail,
    accent: kit.accent,
  };
}
