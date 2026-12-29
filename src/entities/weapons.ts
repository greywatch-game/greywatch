/**
 * weapons.ts — The weapons the player can carry, as a type and as the resolved
 * numbers everything downstream reads.
 * Owns: the derivation from `CONFIG.weapons[id]` to a `WeaponSetup`. Nothing
 * else may re-read that table — Player, CameraSystem and the loadout screen
 * must agree on what is being carried.
 * Invariants: `WeaponId` is derived from the CONFIG table, so the table is the
 * only place a weapon is declared. Holds no state and no geometry: the models
 * are RifleModel's and SmgModel's, and which one is carried is Game's.
 *
 * The sibling of `sights.ts`, and split from it for the reason the two are
 * separate slots: a weapon decides what the round does, an optic decides what
 * you can see when you send it. Neither reads the other.
 */
import { CONFIG, type FireModeId, type MixChannel } from "../config";
import type { SampleId } from "../core/samples";
import { EQUIPMENT_IDS, equipmentSetup, isEquipmentId, type EquipmentId } from "./equipment";

/**
 * A weapon. Derived from the config table rather than written out, so the two
 * cannot drift and a new weapon is one entry plus one model builder.
 */
export type WeaponId = keyof typeof CONFIG.weapons;

/** Every weapon there is a model for — what `ViewModel` builds. */
export const WEAPON_IDS = Object.keys(CONFIG.weapons) as WeaponId[];

export function isWeaponId(value: string): value is WeaponId {
  return Object.prototype.hasOwnProperty.call(CONFIG.weapons, value);
}

/**
 * The sidearm every loadout carries, whatever else is in it.
 *
 * It is an ordinary entry in `CONFIG.weapons` — it fires, reloads, blooms and
 * kicks through exactly the same numbers as the rest, and there is nothing
 * about a pistol the weapon table needed teaching. What makes it a sidearm is
 * only that it is not one of the things the kit screen offers, which is what
 * the split below says and the only place it is said.
 *
 * Declared `as const` rather than as a `WeaponId`, because `PrimaryWeaponId`
 * subtracts it from the union and a widened type would subtract everything.
 */
export const SIDEARM = "pistol" as const;

/**
 * The two slots, by index — which is not an implementation detail: it is
 * exactly what the `1` and `2` keys name, so the number on the key and the
 * number here are the same fact and there is no table in between them to
 * disagree.
 *
 * They live beside `SIDEARM` rather than in `Player` because the AUTHORITY
 * names them too: a round reports the slot it left (`ShotMessage.slot`) and
 * `Match.onShot` reads this side's damage off it, and `server/` cannot import
 * `Player` — it would drag the viewmodel, the materials and the flash mesh
 * into a process with no canvas. A second literal on that side would be
 * exactly the table in between that the paragraph above says there is not.
 */
export const PRIMARY_SLOT = 0;
export const SIDEARM_SLOT = 1;
/**
 * The anti-tank slot — `3`, and the one slot that may not be there at all.
 *
 * A kit carries it only on a map with armour on it (`Game.applyLoadout`), so
 * `Player.slots` is two long or three and every reader of it has to cope with
 * both. That is why `drawSlot` bounds-checks rather than switching on a
 * constant, and why the wheel swaps between the first two: a slot that exists
 * on one map and not the next cannot be half of "the other weapon".
 */
export const EQUIP_SLOT = 2;

/** A weapon the loadout screen can actually offer — anything but the sidearm. */
export type PrimaryWeaponId = Exclude<WeaponId, typeof SIDEARM>;

/** In screen order — the loadout row, and what the cycle keys step through. */
export const PRIMARY_WEAPON_IDS = WEAPON_IDS.filter(
  (id) => id !== SIDEARM,
) as PrimaryWeaponId[];

export function isPrimaryWeaponId(value: string): value is PrimaryWeaponId {
  return isWeaponId(value) && value !== SIDEARM;
}

/**
 * Anything the player may have in their hands — a weapon out of the kit, the
 * sidearm, or the anti-tank item in the third slot.
 *
 * The two id spaces are deliberately disjoint tables rather than one: an AT
 * item is not offered by the weapon row, takes no optic, takes no finish and
 * is not ranked on the kit screen's stat chart, and every one of those would
 * have to be written here as an exception if it were a seventh entry in
 * `CONFIG.weapons`. It is `WeaponSetup.id`'s type because a holster holds one
 * of either and everything downstream of a holster reads that field.
 *
 * The import it rests on is TYPE-ONLY in both directions, so `equipment.ts`
 * and this file are a cycle the compiler resolves and the module graph never
 * has.
 */
export type CarriedId = WeaponId | EquipmentId;

/**
 * Every id `ViewModel` has to have a rig for — the weapons and both AT items.
 *
 * The one list that spans the two tables, and it exists because the viewmodel
 * is the one place that genuinely does not care which of them a thing came
 * out of: it builds a rig per id, enables one, and poses whatever is enabled.
 * Everything else in the game reads one table or the other.
 */
export const CARRIED_IDS: CarriedId[] = [...WEAPON_IDS, ...EQUIPMENT_IDS];

/** The default carry: the weapon the game shipped with. */
export const DEFAULT_WEAPON: PrimaryWeaponId = "rifle";

/**
 * How a weapon is HEARD, as deviations from the reference report.
 *
 * `Sfx.shoot` owns the shape of a gunshot — five layers, in the order the ear
 * resolves them — and this is what one weapon does to that shape.
 * `CONFIG.weapons[id].report` is where the numbers live and what each field
 * means; the short version is that `pitch` is bore, `weight` is charge,
 * `length` is how long it rings, `tail` is how hard it drives the village and
 * the two `action` fields are the mechanism.
 *
 * **Every field is 1 for the reference weapon**, so an all-ones voice is the
 * rifle exactly — which is what a shooter with no weapon of its own is heard
 * as, and why `Sfx` needs no separate default to fall back on.
 */
export interface ReportVoice {
  /**
   * Which fader on the mixer this weapon is heard on (`CONFIG.mix.channels`),
   * or absent for the shared `otherGun`.
   *
   * **Not `level` restated, and the two are set from different evidence.**
   * `level` below is one of the eight DEVIATIONS from the reference report — a
   * claim about the weapon, spent on the synthesis and on the recording alike.
   * This names a slider, and what goes on that slider is what this gun turned
   * out to be worth against the other six once they were all in one firefight.
   * It is the one a person moves by ear (`F4`, `src/dev/mixer/`).
   *
   * It follows the WEAPON rather than the listener: `Sfx.shoot` puts it under
   * the `ownGun` group and `Sfx.botShot` under `worldGun`, so "the sniper is
   * quiet" and "everybody else's guns are loud" stay two separate answers.
   * Optional for `sample`'s reason — a weapon added tomorrow compiles, is
   * audible, and is mixable as gunfire.
   */
  mix?: MixChannel;
  /** Multiplier on every frequency in the report — bore and charge. */
  pitch: number;
  /** Overall level, and read against the weapon's own `fireRate`. */
  level: number;
  /** The leading edge: the first few milliseconds, all of it above 3.6 kHz. */
  snap: number;
  /** The low roll and the chest thump together — how heavy the shot is. */
  weight: number;
  /** How long the body, the roll and the thump ring on. */
  length: number;
  /** How hard the shot drives the shared environment reverb. */
  tail: number;
  /** Pitch of the mechanism, and (inversely) how soon it cycles. */
  actionPitch: number;
  /** How much of the mechanism is heard against the shot — and the reload. */
  actionVol: number;
  /**
   * A RECORDING that stands in for the eight fields above, or absent.
   *
   * Every weapon in the kit names one, and so does the cupola gun on all three
   * hulls (`CONFIG.vehicles.<kind>.mg.report`) — which is why the field is on
   * THIS interface rather than on `WeaponSetup`: a `ReportVoice` is what a
   * thing that shoots sounds like, and a hull's second seat is one of those
   * without being a carried weapon at all. Said once, read only by `Sfx`.
   *
   * **It stays optional and that is not vestigial**: a weapon added tomorrow
   * compiles without one and is heard as the synthesis, which is also what
   * every one of these is heard as before the decode lands.
   *
   * **What it turns OFF is four of the eight, and `pitch` is the one to know
   * about.** The eight are DEVIATIONS from the reference report — that is the
   * whole shape of this interface, and why the rifle's row is all ones — so
   * `pitch` says "this weapon's bore and charge, against the rifle's", and a
   * recording OF that weapon has already said it. `Sfx` plays a sample at its
   * per-shot wobble alone. `snap`, `weight` and `length` are the three the
   * file genuinely subsumes and are simply not read while it plays; what
   * still applies is `level` (a mix decision, not a claim about the weapon)
   * and `tail` (how hard the shot drives the VILLAGE, which is the game's
   * question and not the recording's). The eight are still live for the
   * synthesis, which is what a caller gets whenever the sample has not
   * arrived — see `src/core/samples.ts` for why that is a preference and
   * never a requirement.
   */
  sample?: SampleId;
}

/**
 * One position of the fire selector, resolved into the four facts the trigger
 * actually runs on.
 *
 * **`Player.tryShot` reads THIS and never the weapon**, which is the whole of
 * how a selector works: does the trigger have to come up, how many rounds does
 * one pull spend, what is the gap between them and what is the gap after the
 * last — the four fields below are exactly what that method was already
 * reading, so switching position is one index moving and no branch anywhere.
 *
 * `shotInterval` is the position's and not the weapon's, and the carbine is
 * why: `CONFIG.weapons.carbine.fireRate` is the rate INSIDE its burst and was
 * never a ceiling on a trigger finger, so its `semi` position states its own.
 * The weapon's own figure stays on `WeaponSetup` — the authority's rate bucket
 * wants the most permissive number there is (`server/Match.ts`), because a
 * bucket is a refusal and a refusal has to be one no honest client can earn.
 */
export interface FireMode {
  id: FireModeId;
  /** The word for it, on the HUD's kit line and the kit screen's button. */
  name: string;
  /** The trigger has to come up between pulls. */
  semiAuto: boolean;
  /** Rounds one pull spends — 1 on everything but a `burst` position. */
  burst: number;
  /** Seconds after a burst's last round before the next pull may leave. */
  burstCycle: number;
  /** Seconds between rounds while the trigger is allowed to speak. */
  shotInterval: number;
}

/**
 * Resolves one selector position against the weapon carrying it.
 *
 * The rules of a position are the position's and the numbers under it are the
 * weapon's: `semi` and `auto` differ only in the latch, and `burst` is the one
 * that reaches for `burst`/`burstCycle` — which is why a weapon listing it and
 * stating a `burst` of 1 is a bug rather than a weapon that fires one round.
 */
function fireMode(
  m: { readonly id: FireModeId; readonly fireRate?: number },
  w: (typeof CONFIG.weapons)[WeaponId],
): FireMode {
  const shotInterval = 1 / (m.fireRate ?? w.fireRate);
  if (m.id === "burst") {
    if (import.meta.env.DEV && w.burst <= 1) {
      throw new Error(`${w.name}: a burst position needs a burst above 1`);
    }
    return {
      id: "burst",
      name: `burst ×${w.burst}`,
      semiAuto: true,
      burst: w.burst,
      burstCycle: w.burstCycle,
      shotInterval,
    };
  }
  return {
    id: m.id,
    name: m.id === "auto" ? "auto" : "semi",
    semiAuto: m.id === "semi",
    burst: 1,
    burstCycle: 0,
    shotInterval,
  };
}

/**
 * Everything a carried weapon decides, resolved once when it is picked up.
 *
 * Every field is a plain `number` on purpose, and the one nested block is
 * plain numbers for the same reason. `CONFIG` is `as const`, so the table's
 * own fields are literal types and a `let` holding one cannot be reassigned;
 * resolving through here is what lets the rest of the game treat a weapon's
 * stats as numbers that happen to differ from one to the next.
 */
export interface WeaponSetup {
  id: CarriedId;
  name: string;
  short: string;
  /** What a round does at or inside `falloffNear`. */
  damage: number;
  /** …and at or beyond `falloffFar`, lerped between the two. */
  damageFar: number;
  falloffNear: number;
  falloffFar: number;
  /** Rounds per second — the weapon's own cycling rate, which on the carbine
   *  is the rate WITHIN its burst and on nothing else is anything but the
   *  ceiling. A POSITION may hold its own; see `FireMode.shotInterval`. */
  fireRate: number;
  /**
   * The fire selector, in the order it walks, and `modes[0]` is what the
   * weapon is carried on. One entry is a weapon with no selector.
   *
   * **The list is the weapon's and the POSITION is the holster's** — which
   * one is selected belongs to the magazine's side of `Player`, because a
   * weapon put away on `semi` comes back on `semi` exactly as it comes back
   * half-empty.
   */
  modes: readonly FireMode[];
  /**
   * Whether this weapon's fire cooldown is a GESTURE — a bolt worked by hand
   * between rounds — rather than an action that cycles itself.
   *
   * It changes no rule: `shotInterval` already stops the trigger and the round
   * is unaffected. What it decides is that `ViewModel` plays the cycle over
   * that clock and takes the sight picture away while it runs, which on the one
   * weapon that sets it is the entire cost of the weapon. See
   * `Player.cycleProgress`, and `CONFIG.weapons.rifle.boltCycle` for the
   * argument.
   */
  boltCycle: boolean;
  magSize: number;
  reloadTime: number;
  spreadHip: number;
  spreadAds: number;
  /** Where a round from this weapon stops (m). */
  range: number;
  /**
   * Scales the per-shot aim kick — the MOMENT, how far the muzzle tips. Read
   * by `Player.recoilKick` and by nothing else.
   */
  recoilMult: number;
  /**
   * How hard the shot SHOVES, which is a different quantity from how far it
   * tips the muzzle and is spent on entirely different things: the settle
   * spring's constants and the post-shot unsteadiness (`CameraSystem`), the
   * view punch's amplitude (`Player.punchShock`) and the viewmodel's own
   * travel (`Player.kickWeight`). It reaches no angle at all.
   */
  recoilImpulse: number;
  /** Which way the horizontal kick drifts, -1 (left) to +1 (right). */
  yawBias: number;
  /** Scales both the per-shot spread bloom and its ceiling. */
  bloomMult: number;
  /** Multiplier on the ADS blend rate, alongside the fitted optic's own. */
  adsSpeedMult: number;
  /** Scales the aimed hold sway — how steady this weapon is in the hands. */
  swayMult: number;
  /** What it weighs, the rifle being 1 — see `CONFIG.weapons.rifle.mass`. */
  mass: number;
  /** Hip-pose shift along the camera axis: what puts this weapon's butt in the shoulder. */
  hipZ: number;
  /** …and across it, for a weapon that hangs below its bore rather than above. */
  hipY: number;
  /**
   * How far the weapon is TURNED in the hands at hip, in radians, on top of
   * the shared `viewmodel.hipRot`.
   *
   * The third of the hip-pose knobs and the one that is about SHAPE rather
   * than length: every gun in the kit is a receiver held below and right of
   * the eye, so a small shared yaw frames all six. A launcher is a tube whose
   * rear end is a bell fifteen centimetres across half a metre from the lens —
   * pointed away it is a disc with the rest of the weapon hidden behind it,
   * and no amount of `hipZ` or `hipY` fixes that, because the problem is that
   * the eye is looking down the bore. Turning it outboard is what puts the
   * tube, the shield and the warhead broadside where they can be read.
   *
   * Positive is OUTBOARD — Babylon is left-handed, so a positive `rotY` takes
   * the muzzle (+z) toward +x, the same convention `viewmodel.sprintRot`
   * documents from the other side.
   */
  hipYaw: number;
  /** Seconds this weapon takes to come up when swapped to. */
  drawTime: number;
  /** What this weapon sounds like — see `ReportVoice`. */
  report: ReportVoice;
  /** Seconds between rounds — `1 / fireRate`, resolved once. */
  shotInterval: number;
}

/** What a `mass` of 1 is, kg, for anything that prints one: the rifle, loaded. */
export const RIFLE_KG = 4.7;

/**
 * The share of every pace a body keeps with this much in its hands, 1 up to a
 * rifle's weight and never over it (`CONFIG.player.loadSlows`). One formula for
 * the body that is slowed and the screen that says so.
 */
export function loadedPace(mass: number): number {
  return 1 - CONFIG.player.loadSlows * Math.max(0, mass - 1);
}

/**
 * Resolves a weapon's config entry into the numbers the player and the camera
 * run on. Called when the loadout changes, never per frame.
 */
export function weaponSetup(id: WeaponId): WeaponSetup {
  const w = CONFIG.weapons[id];
  return {
    id,
    name: w.name,
    short: w.short,
    damage: w.damage,
    damageFar: w.damageFar,
    falloffNear: w.falloffNear,
    falloffFar: w.falloffFar,
    fireRate: w.fireRate,
    modes: w.modes.map((m) => fireMode(m, w)),
    boltCycle: w.boltCycle,
    magSize: w.magSize,
    reloadTime: w.reloadTime,
    spreadHip: w.spreadHip,
    spreadAds: w.spreadAds,
    range: w.range,
    recoilMult: w.recoilMult,
    recoilImpulse: w.recoilImpulse,
    yawBias: w.yawBias,
    bloomMult: w.bloomMult,
    adsSpeedMult: w.adsSpeedMult,
    swayMult: w.swayMult,
    mass: w.mass,
    hipZ: w.hipZ,
    hipY: w.hipY,
    hipYaw: w.hipYaw,
    drawTime: w.drawTime,
    report: w.report,
    shotInterval: 1 / w.fireRate,
  };
}

/**
 * Resolves whatever is in the hands, out of whichever table owns it.
 *
 * The one place the two id spaces are joined, and it exists because a handful
 * of call sites genuinely hold a `CarriedId` and want the numbers behind it —
 * the viewmodel building a rig, the camera taking a fit, the HUD captioning a
 * slot. Everything else knows which table it is asking about and calls
 * `weaponSetup` or `equipmentSetup` directly.
 */
export function carriedSetup(id: CarriedId): WeaponSetup {
  return isEquipmentId(id) ? equipmentSetup(id) : weaponSetup(id);
}
