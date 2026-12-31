/**
 * skarnvik/environment.ts — What the mining town is seen under: a clear arctic
 * night over snow. Pairs with layout.ts in `world/maps.ts`.
 *
 * The sky is Hollowmere's kind of night with the northern lights hung in it and
 * most of the cloud taken out. The decision everything else follows is that the ground is LIGHTER than everything standing
 * on it, so a body is a dark shape at range without a lamp on it; the bare ice
 * is the exception, and is dark, so a body there is seen against the drifts.
 */
import type { EnvironmentSpec } from "../environment";

export const SkarnvikEnvironment: EnvironmentSpec = {
  floorColor: "#8d9db3",
  floorSurface: "snow",
  ridgeColor: "#5d6c82",
  ridgeScreeColor: "#7c8ba1",
  accentColor: "#7fe0a0",
  skyColor: "#0b1826",
  fogColor: "#1d3240",
  fogStart: 60,
  // Past the play square's side: the look up the mountain is the map's subject.
  fogEnd: 420,
  mistColor: "#2b4350",
  mistHeight: 3,
  mistStrength: 0.2,
  // Snow blown up against the foot of every wall, which is what this map's grime is.
  wear: { color: "#93a4ba", amount: 0.4 },
  snow: { color: "#93a4ba", amount: 1, ice: { color: "#24383a", below: -0.33 } },
  lighting: {
    color: "#bcd2ff",
    intensity: 1.35,
    // The moon over the fjord, so the slope faces it. Its HEIGHT is the snow's: the key falls in
    // bands, and at 38 degrees level ground lay on the edge of one, where every grain of a
    // white floor is in one or the other. Here it is in the middle of its own.
    direction: [-0.37, -0.75, 0.55],
    ambientColor: "#22303f",
    ambientIntensity: 1.0,
    skyLightColor: "#3c6a70",
    skyLightIntensity: 0.4,
    rimColor: "#8fffc8",
    rimIntensity: 0.3,
    shadowWindow: 150,
  },
  // Snow, in flurries, down the one wind (`CONFIG.wind.dir`).
  particles: {
    color: "#dfe8f2",
    emissive: false,
    count: 6800,
    size: 0.095,
    riseSpeed: -1.4,
    drift: [3.9, 3.15],
    volume: 50,
    falling: true,
    flurry: { swing: 0.9, wave: 9, rate: 1.7, flutter: 0.12 },
  },
  smoke: { deep: "#151b29", shade: "#252d3e", body: "#465066", lit: "#838fa8", away: "#26344e" },
  sky: {
    zenithColor: "#0a1428",
    horizonColor: "#2a5a58",
    moonGlowColor: "#7ea0d8",
    moonlit: {
      zenith: "#070e1e",
      high: "#0f2438",
      low: "#1f4650",
      halo: { color: "#9dbcf0", strength: 0.7 },
      moon: { color: "#f4f7ff", seas: "#b4bac6", radius: 2.2 },
      stars: { color: "#e4ecff", strength: 1.4 },
      band: { color: "#7f95c4", strength: 0.08 },
      // Along the fjord, so the look up the mountain and the look out over the ice both face them.
      aurora: { hem: "#d86fb0", body: "#4dffa8", crown: "#8a5cf0", strength: 1, bearing: 78 },
      // Little of it, and dark: a pale cloud in front of the lights is taken for them.
      cloud: { heart: "#101d2e", thin: "#22384c", silver: "#b9d6e6" },
      shape: [-0.75, 1.5, 1.5],
      strokes: 256,
      opening: 1250,
      shaft: { color: "#b9cffc", strength: 0.34, sparing: { far: 0.86, near: 0.16 } },
      haze: { color: "#2a4a58", strength: 1, high: "#ffffff" },
      shadow: { lit: 0.7, from: 0.35, soft: 0.3 },
    },
  },
  grade: {
    vignette: 0.36,
    contrast: -0.25,
    shade: { color: "#5f9ac8", tint: 0.2, open: 0.25 },
    // Cool, where the other nights' is a lamp's gold: the brightest thing here is snow in full
    // moonlight, and gold on that is cream.
    glow: { color: "#cfe6ff", tint: 0.2 },
  },
};
