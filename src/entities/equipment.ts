/**
 * equipment.ts — The anti-tank slot's two items, as a type and as the resolved
 * numbers everything downstream reads.
 * Owns: the derivation from `CONFIG.equipment[id]` to a `WeaponSetup` the
 * carry path can hold, the ordnance figures a detonation is resolved with,
 * and `resolveOrdnance`, the one place those figures are SPENT — on the client
 * offline and on the authority alike. Nothing else may re-read that table.
 * Invariants: `EquipmentId` is derived from the CONFIG table, so the table is
 * the only place an AT item is declared. Holds no state and no geometry: the
 * models are `RpgModel`'s and `MineModel`'s, and which one is carried is
 * `Game`'s.
 *
 * The third sibling of `weapons.ts` and `sights.ts`, and it is a slot rather
 * than a row on one of theirs for the reason they are separate from each
 * other: a weapon decides what the round does, an optic decides what you can
 * see when you send it, and this decides what a tank has to be afraid of.
 * Neither of the other two reads it.
 *
 * **An AT item is CARRIED as an ordinary weapon and RESOLVED as nothing like
 * one.** `equipmentSetup` hands back a plain `WeaponSetup`, so the holster,
 * the swap, the draw, the viewmodel, the camera fit and the HUD caption all
 * work on it with nothing taught about it — and every field that would make it
 * a gun is a constant here saying it is not: no fall-off, no spread, no burst,
 * and a `reloadTime` of zero that nothing may reach, because
 * `Player.startReload` refuses this slot outright. What one life carries is
 * `CONFIG.equipment[id].carried` and there is no resupply, exactly as with the
 * grenade pouch.
 *
 * **Gotcha: the import from `weapons.ts` must stay TYPE-ONLY**, and the failure
 * is a blank page rather than a compiler error. That file imports VALUES from
 * this one (`EQUIPMENT_IDS`, `equipmentSetup`, `isEquipmentId`), so a value
 * pulled back the other way makes the cycle a real one in the module graph and
 * whichever side the bundler evaluates second reads a binding that does not
 * exist yet — `Cannot access 'EQUIPMENT_IDS' before initialization`, thrown
 * before `Game` is ever constructed. Build the literal here instead, as
 * `SELECTOR` below does.
 */
import { CONFIG } from "../config";
import type { OrdnanceHit } from "../systems/AntiTankSystem";
import type { GrenadeSystem } from "../systems/GrenadeSystem";
import type { FireMode, WeaponSetup } from "./weapons";

/**
 * An anti-tank item. Derived from the config table rather than written out, so
 * the two cannot drift and a third item is one entry plus one model builder.
 */
export type EquipmentId = keyof typeof CONFIG.equipment;

/** In screen order — the kit row, and what the cycle keys step through. */
export const EQUIPMENT_IDS = Object.keys(CONFIG.equipment) as EquipmentId[];

export function isEquipmentId(value: string): value is EquipmentId {
  return Object.prototype.hasOwnProperty.call(CONFIG.equipment, value);
}

/** The default pick: the launcher, which is the one that can chase a hull. */
export const DEFAULT_EQUIPMENT: EquipmentId = "rpg";

/**
 * What a detonation is worth: what it does to the hull it struck, and what it
 * does to everything else.
 *
 * Two numbers rather than one falloff for the reason `CONFIG.equipment`'s
 * header gives — a curve that reaches a hull's centre from its nose kills
 * infantry at eight metres. `resolveOrdnance` is the one place both are
 * spent, because the direct hit is a `Hittable` and the splash is
 * `GrenadeSystem`'s.
 */
export interface OrdnanceEffect {
  /** What the hull it struck takes, as a `shell`. */
  damage: number;
  /** How near a hull's centre has to be for that to be a strike on it. */
  contactRadius: number;
  /** The splash, as `GrenadeSystem.blastAt` takes it. */
  blast: {
    radius: number;
    inner: number;
    damage: number;
    power: number;
  };
}

/** What one AT item does when it goes off. Called at a detonation, not per frame. */
function ordnanceEffect(id: EquipmentId): OrdnanceEffect {
  const e = CONFIG.equipment[id];
  return {
    damage: e.damage,
    contactRadius: e.contactRadius,
    blast: {
      radius: e.blast.radius,
      inner: e.blast.inner,
      damage: e.blast.damage,
      power: e.blast.power,
    },
  };
}

/**
 * One rocket or one mine going off: the hull it struck, then the blast.
 *
 * **One copy, the simulation core's** (offline and on the authority alike),
 * and it has to be: the authority's used to be `Game.resolveOrdnance` "to the
 * line", which is what a second copy always says until the day it stops
 * being true. `blasts` is the simulation's own
 * `GrenadeSystem`, handed in rather than imported — the one implementation of
 * an explosion in the game. A client in a MATCH must not call this at all:
 * its rocket is a prediction and the authority's `explode` event draws the
 * only fireball (`Game.wireAntiTank`).
 *
 * `hit.at` is `AntiTankSystem`'s own live vector, valid for the length of this
 * call — `blastAt` clones what it keeps, and nothing here holds it.
 */
export function resolveOrdnance(
  hit: OrdnanceHit,
  blasts: Pick<GrenadeSystem, "blastAt">,
): void {
  const e = ordnanceEffect(hit.kind);
  // The direct hit, which is the thing a falloff cannot express: a rocket that
  // stopped ON a hull, or a mine a hull drove over. `shell` is what gets
  // through `CONFIG.vehicles.tank.resist`, and it is the whole reason this kit
  // exists.
  if (hit.hull) hit.hull.takeDamage(e.damage, hit.at, "shell");
  // …and the splash. `by` is whoever fired it, so a kill lands on their row
  // exactly as a grenade's does — the core's `onBlastHit` is already wired
  // for it and needed no arm.
  blasts.blastAt(hit.at, hit.team, hit.by, {
    radius: e.blast.radius,
    inner: e.blast.inner,
    damage: e.blast.damage,
    kind: "shell",
    power: e.blast.power,
  });
}

/**
 * Resolves an AT item's config entry into the numbers the player and the
 * camera run on — the same `WeaponSetup` a rifle resolves to, so nothing
 * downstream of the holster has heard of this file.
 *
 * The constants below are the whole difference between an AT item and a gun,
 * and each of them is a statement rather than a placeholder:
 * - `damage`/`damageFar` are 0 and the fall-off band is degenerate, because
 *   nothing here fires a bullet. What an AT item is worth is
 *   `ordnanceEffect`, resolved at the detonation and never through
 *   `CombatSystem.fire`.
 * - `magSize` IS `carried`. There is no magazine and no reserve: the whole
 *   of a life's ammunition is in the hands, which is what makes the count on
 *   the HUD the number that matters.
 * - `reloadTime` is 0 and unreachable — `Player.startReload` refuses this
 *   slot, so a spent launcher is a spent launcher until the next life.
 * - the selector is one `semi` position: one trigger pull is one rocket or
 *   one mine, holding the button may never spend the second, and there is
 *   nothing a second position could offer a tube that fires twice a life.
 * - the spreads are 0. A rocket goes where the tube points and a mine goes
 *   where the hands put it, so there is no cone for the reticle to lie about.
 */
/**
 * The one selector position an AT item has, spelled out here rather than built
 * by a helper in `weapons.ts` — see the header's gotcha about that import.
 *
 * `shotInterval` is filled per item; everything else is what "one pull, one
 * rocket" means, and there is nothing a second position could offer a tube
 * that fires twice a life.
 */
const SELECTOR: FireMode = {
  id: "semi",
  name: "semi",
  semiAuto: true,
  burst: 1,
  burstCycle: 0,
  shotInterval: 0,
};

export function equipmentSetup(id: EquipmentId): WeaponSetup {
  const e = CONFIG.equipment[id];
  const c = e.carry;
  return {
    id,
    name: e.name,
    short: e.short,
    damage: 0,
    damageFar: 0,
    falloffNear: 1,
    falloffFar: 1,
    fireRate: c.fireRate,
    modes: [{ ...SELECTOR, shotInterval: 1 / c.fireRate }],
    // Both AT items run a cooldown and NEITHER is a bolt. The launcher's is a
    // gesture and is played as one, but through `muzzleLoad` and
    // `Player.loadProgress` — a rocket going down a bore, which is a different
    // thing from an action being worked and has its own timeline.
    boltCycle: false,
    magSize: e.carried,
    reloadTime: 0,
    spreadHip: 0,
    spreadAds: 0,
    range: c.range,
    recoilMult: c.recoilMult,
    recoilImpulse: c.recoilImpulse,
    yawBias: c.yawBias,
    bloomMult: c.bloomMult,
    adsSpeedMult: c.adsSpeedMult,
    swayMult: c.swayMult,
    mass: c.mass,
    hipZ: c.hipZ,
    hipY: c.hipY,
    hipYaw: c.hipYaw,
    drawTime: c.drawTime,
    report: c.report,
    shotInterval: 1 / c.fireRate,
  };
}
