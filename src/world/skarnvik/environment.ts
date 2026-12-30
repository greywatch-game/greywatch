/**
 * skarnvik/environment.ts — What the mining town is seen under: a clear arctic
 * night over snow. Pairs with layout.ts in `world/maps.ts`.
 *
 * A PLACEHOLDER, built out of what the other maps already have: the sky is a
 * moonlit one with a green horizon standing in for the aurora. The decision here
 * that is the map's own is that the ground is LIGHTER than everything standing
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
  // Snow, coming down slowly.
  particles: { color: "#dfe8f2", emissive: false, count: 4000, size: 0.07, riseSpeed: -0.6 },
  smoke: { deep: "#151b29", shade: "#252d3e", body: "#465066", lit: "#838fa8", away: "#26344e" },
  sky: {
    zenithColor: "#0a1428",
    horizonColor: "#2a5a58",
    moonGlowColor: "#7ea0d8",
    moonlit: {
      zenith: "#070e1e",
      high: "#0f2438",
      low: "#2c5a58",
      halo: { color: "#9dbcf0", strength: 0.7 },
      moon: { color: "#f4f7ff", seas: "#b4bac6", radius: 2.2 },
      stars: { color: "#e4ecff", strength: 1.4 },
      band: { color: "#6fd8a8", strength: 0.2 },
      cloud: { heart: "#16283a", thin: "#3f6f72", silver: "#d3f3ea" },
      shape: [-0.45, 1.5, 1.5],
      strokes: 256,
      shaft: { color: "#a9e6d5", strength: 0.18 },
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
