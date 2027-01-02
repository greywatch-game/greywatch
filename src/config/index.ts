/**
 * config/index.ts — the composed `CONFIG`, and the only thing that imports the
 * sections.
 * Owns: nothing of its own. It is the spine: every tunable lives in a section
 * module beside this one, and this file is how they are read as one object.
 * Invariant: ALL gameplay/balance tunables live in this directory. No gameplay
 * magic numbers elsewhere; art/geometry constants stay in their model file.
 * Gotcha: `as const` gives fields literal types — `let x = CONFIG.bots.x` then
 * reassigning fails to compile. Annotate `let x: number` instead.
 * Gotcha: each section is `as const` in its own file AND spread readonly here,
 * so the composed type is identical to the single-file version it replaced.
 * Keep the per-value comments: they record why a number is what it is.
 */

import { conquest } from "./conquest";
import { score } from "./score";
import { bots, nav } from "./bots";
import { player } from "./player";
import { weapons, combat, gunfeel } from "./weapons";
import { recoil } from "./recoil";
import { sights } from "./sights";
import { viewmodel } from "./viewmodel";
import { glass } from "./glass";
import { grenade } from "./grenade";
import { molotov } from "./molotov";
import { equipment, antiTankBots } from "./equipment";
import { camera } from "./camera";
import { aimAssist } from "./aimAssist";
import { input, rumble } from "./input";
import { touch } from "./touch";
import { audio } from "./audio";
import { mix } from "./mix";
import { graphics, effects } from "./graphics";
import { minimap, damageIndicator, pauseCard, squadMarks, orderWheel } from "./hud";
import { net } from "./net";
import { profiling } from "./profiling";
import { lighting } from "./lighting";
import { gi } from "./gi";
import { ao, map, water, grass, wear, snow, scatter } from "./world";
import { sky } from "./sky";
import { wind } from "./wind";
import { teams } from "./teams";
import { vehicles } from "./vehicles";

export { FOG_WALL } from "./fogWall";
export { type FireModeId } from "./weapons";
export {
  CHANNEL_GROUPS,
  MIX_CHANNELS,
  MIX_GROUPS,
  type MixChannel,
  type MixGroup,
} from "./mix";

export const CONFIG = {
  ao,
  wear,
  snow,
  conquest,
  score,
  bots,
  nav,
  map,
  scatter,
  player,
  weapons,
  combat,
  recoil,
  gunfeel,
  glass,
  grenade,
  molotov,
  equipment,
  antiTankBots,
  camera,
  sights,
  viewmodel,
  aimAssist,
  input,
  rumble,
  touch,
  audio,
  mix,
  effects,
  graphics,
  minimap,
  squadMarks,
  orderWheel,
  damageIndicator,
  pauseCard,
  net,
  profiling,
  lighting,
  gi,
  water,
  grass,
  wind,
  sky,
  teams,
  vehicles,
} as const;
