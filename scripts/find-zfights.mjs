/**
 * Finds the Z-FIGHTING a player can see, and names the surfaces doing it —
 * `npm run zfight`.
 *
 * Owns: a report, and when asked one JSON file and a photograph a case.
 *
 * **It asks the PICTURE whether, and the TRIANGLES what.** Each map is built by
 * the real client in a real browser and drawn from eye positions a player can
 * reach (the nav graph's walkable surfaces, seeded), looking at a building. The
 * frame is held, then drawn again with the camera's near plane moved by a hair,
 * which changes how every depth ROUNDS and nothing else — so a pixel that
 * changes is one whose surface was decided by rounding, which is what strobes
 * as a player walks. Each is then cast back through the map's own triangles
 * (`lib/triangleWorld.mjs`) and the two faces under it are named by what they
 * are part of and their colours.
 *
 * **Triangles alone cannot answer it**: most overlapping faces of two colours
 * are inside something, or resolve the same way at every pixel, and a list of
 * them is thousands long with the handful anybody sees lost in it.
 *
 * What a pixel is counted as:
 * - `tie` — two colours on one plane. It fights at every distance, and it is a
 *   BUILDER's to fix: stand one proud of the other
 *   (`.claude/skills/model-detail/craft.md`).
 * - `far` — two faces with a gap between them that the depth buffer cannot tell
 *   apart from there. A depth32 behind a 5 cm near plane resolves about
 *   `distance^2 * 1.2e-6` metres, so 1 cm is gone by ~90 m. No builder can fix
 *   it but by a wider gap.
 * - `marks` — two faces of ONE colour on one plane: what fights is the paint.
 * - `speckle` — one face with nothing behind it, whose own shading is noise. A
 *   few hundred pixels of it are the edges of carved boards and gravel, a pixel
 *   wide, and do not show; a face covered in it does (`docs/rendering.md`,
 *   `vFromEye`). Judge it with `--photos`.
 * - `other` — nothing found: a prop, the grass, the water or an ink line, which
 *   are not in the triangles.
 *
 * Every view is drawn twice before anything is moved, and a pixel that differs
 * between those two is dropped, so what the hold misses is not counted. A view
 * from nearer a wall than a player's radius is dropped too.
 *
 * With `--kind` or `--at` each fight is printed in its BUILDER's frame too: the
 * box round each of the two triangles, in the placement's own coordinates, and
 * the params it was built with.
 *
 * Flags: `--maps a,b`; `--views n` a map (100: all seven maps in about a minute); `--seed n` for other
 * views; `--kind shophouse,quay` looks only at those; `--at x,z` looks only at
 * that spot, from round it; `--top n` cases to print; `--jobs n` browsers at
 * once (3); `--photos dir` the worst view of each printed case, and beside it
 * the same with its flickering pixels marked; `--out file` everything as JSON.
 *
 * Not a gate: it needs a GPU (`VERIFYING.md`), and it is a SAMPLE — a clean run
 * says nothing was seen, never that nothing is there.
 */
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { holdDeploy, launchClient } from "./browser.mjs";
import { MAPS, root } from "./collision-hash.mjs";
import { startDevServer } from "./dev-server.mjs";
import { installFrameAdapter } from "./lib/frameAdapter.mjs";
import { TriangleWorld } from "./lib/triangleWorld.mjs";

const WIDTH = 1600;
const HEIGHT = 900;
/** What the near plane is multiplied by: enough to round every depth afresh, and to move no surface. */
const NUDGES = [1.002, 1.006];
/** How far a channel must move to count, of 255. */
const MOVED = 10;
/** Pixels kept a view to be cast; the rest are counted through them. */
const CAST = 150;
/** Under this gap two faces are on one plane, metres. */
const ONE_PLANE = 3e-4;
/** Half a depth32 step just under 1. */
const ULP = 2 ** -24;
/** Kinds with too little of them to be worth walking up to. */
const NOT_A_SUBJECT = /road|fence|wall|lamp|barrel|crate|cart|trough|barrier|car$/i;
const DEPLOY_TIMEOUT_MS = 300_000;

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const maps = arg("--maps")?.split(",") ?? MAPS.map((m) => m.id);
const viewCount = Number(arg("--views", 100));
const seed = Number(arg("--seed", 1));
const kinds = arg("--kind")?.split(",");
const spot = arg("--at")?.split(",").map(Number);
const top = Number(arg("--top", 30));
const jobs = Number(arg("--jobs", 3));
const photoDir = arg("--photos");
const outFile = arg("--out");

/** mulberry32: the same views for the same seed on every machine. */
function seeded(from) {
  let s = (from * 0x9e3779b1) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** IN THE PAGE, before it boots: keeps each surface's arrays, and each pane's own transform. */
function keepGeometry() {
  window.__zGeometry = [];
  window.__zErrors = [];
  window.addEventListener("error", (e) => window.__zErrors.push(String(e.message)));
  window.addEventListener("unhandledrejection", (e) => window.__zErrors.push(String(e.reason?.message ?? e.reason)));
  window.__surfaceSink = (index, g) => {
    window.__zGeometry[index] = {
      positions: Float32Array.from(g.positions),
      indices: Uint32Array.from(g.indices),
      uvs2: g.uvs2 ? Float32Array.from(g.uvs2) : null,
    };
  };
}

/** IN THE PAGE: builds the round, and waits until its frames are drawn and settled. */
async function buildRound(deadlineMs) {
  const g = window.__celshock;
  const glass = g.glassDraw;
  const add = glass.add;
  // A pane keeps its placement's transform rather than having it baked in.
  glass.add = function (...a) {
    const p = window.__zGeometry[a[1]];
    const m = a[3];
    if (p) p.world = Float32Array.from(m);
    else (window.__zPanes ??= new Map()).set(a[1], Float32Array.from(m));
    return add.apply(this, a);
  };
  g.startRound();
  const until = performance.now() + deadlineMs;
  while (g.state !== "deploy") {
    if (window.__zErrors.length > 0) throw new Error(window.__zErrors[0]);
    if (performance.now() > until) throw new Error(`never reached deploy (state "${g.state}")`);
    await new Promise((r) => setTimeout(r, 50));
  }
  const frame = window.__refFrame();
  while (!frame.ready()) await frame.drawn();
  // No bodies: the roster re-shows a living one every frame, so it draws none past 0 m.
  g.net?.roster?.setViewDistance(0);
  for (const body of g.net?.roster?.soldiers ?? []) body.setEnabled(false);
  for (let i = 0; i < 30; i++) await frame.drawn();
  // Held: every clock that moves a pixel by itself. What this misses, the
  // second still frame of each view finds.
  const still = () => {};
  g.sky.update = still;
  g.lightning.step = still;
  g.gi.update = still;
  g.mats.updateWind = still;
  if (g.grass) g.grass.update = still;
  if (g.water) g.water.update = still;
  const light = g.lighting.update;
  g.lighting.update = (_dt, eye, mats) => light.call(g.lighting, 0, eye, mats);
  frame.particles(false);
}

/** IN THE PAGE: the map's triangles posted to `port`, and what names them handed back. */
async function handOver([port, id]) {
  const g = window.__celshock;
  const config = (await import("/src/config/index.ts")).CONFIG;
  const send = (name, data) =>
    fetch(`http://127.0.0.1:${port}/${id}/${name}`, { method: "POST", mode: "no-cors", body: new Blob([data]) });
  const records = g.map.world.surfaces;
  const parts = window.__zGeometry;
  const vertices = parts.reduce((n, p) => n + p.positions.length / 3, 0);
  const positions = new Float32Array(vertices * 3);
  const slots = new Uint16Array(vertices);
  const indices = new Uint32Array(parts.reduce((n, p) => n + p.indices.length, 0));
  const surfaces = [];
  let v = 0;
  let i = 0;
  parts.forEach((p, n) => {
    const world = p.world ?? window.__zPanes?.get(n);
    const count = p.positions.length / 3;
    for (let k = 0; k < count; k++) {
      const x = p.positions[k * 3], y = p.positions[k * 3 + 1], z = p.positions[k * 3 + 2];
      for (let a = 0; a < 3; a++) {
        positions[(v + k) * 3 + a] = world ? world[a] * x + world[4 + a] * y + world[8 + a] * z + world[12 + a] : p.positions[k * 3 + a];
      }
      if (p.uvs2) slots[v + k] = Math.round(p.uvs2[k * 2]);
    }
    for (let k = 0; k < p.indices.length; k++) indices[i + k] = p.indices[k] + v;
    const r = records[n];
    surfaces.push({
      material: r.material?.name ?? "none",
      bias: r.material?.zOffsetUnits ?? 0,
      shadowOnly: Boolean(r.metadata?.shadowOnly),
      first: i / 3,
      triangles: p.indices.length / 3,
      pieces: r.pieces.map((q) => [q.piece, q.indexStart / 3, q.indexCount / 3]),
    });
    v += count;
    i += p.indices.length;
  });
  window.__zGeometry = null;
  const nav = g.map.nav.debugSnapshot();
  const eyes = [];
  for (let s = 0; s < nav.surfaceCount; s++) {
    if (!nav.walkable[s]) continue;
    const cell = nav.surfaceCell[s];
    eyes.push(
      ((cell % nav.dim) + 0.5) * nav.cellSize + nav.origin,
      nav.heights[s] + config.camera.eyeHeight,
      (Math.floor(cell / nav.dim) + 0.5) * nav.cellSize + nav.origin,
    );
  }
  await Promise.all([send("positions", positions), send("slots", slots), send("indices", indices), send("eyes", new Float32Array(eyes))]);
  const layout = g.mapDef.layout;
  return {
    surfaces,
    half: (nav.dim * nav.cellSize) / 2,
    pieces: g.map.world.pieces.map((p) => {
      if (p.list !== "placements") return { kind: "scatter" };
      const { kind, x, z, y = 0, rotY = 0, params } = layout.placements[p.index];
      return { kind, x, z, y: g.map.terrain.heightAt(x, z) + y, rotY, params };
    }),
    albedo: [...g.mapBuilder.paletteSlots],
    glow: [...g.mapBuilder.glowSlots],
    radius: config.player.radius,
    near: g.cameraSys.camera.minZ,
    reach: g.mapDef.environment.fogEnd ?? 120,
  };
}

/**
 * IN THE PAGE: each view drawn still, still again, then once a nudge — and the
 * pixels a nudge changed. With `picture`, the frame and its marked twin as well.
 */
async function sweepViews({ views, width, height, nudges, moved, cast, picture }) {
  const g = window.__celshock;
  const frame = window.__refFrame();
  const camera = g.cameraSys.camera;
  const Vec3 = camera.position.constructor;
  const canvas = frame.canvas();
  const flat = new OffscreenCanvas(width, height);
  const ink = flat.getContext("2d", { willReadFrequently: true });
  const near = camera.minZ;
  const grab = async () => {
    await frame.drawn();
    ink.drawImage(canvas, 0, 0, width, height);
    return ink.getImageData(0, 0, width, height).data;
  };
  const mark = (a, b, into) => {
    for (let i = 0; i < width * height; i++) {
      const j = i * 4;
      if (Math.abs(a[j] - b[j]) > moved || Math.abs(a[j + 1] - b[j + 1]) > moved || Math.abs(a[j + 2] - b[j + 2]) > moved) into[i] = 1;
    }
  };
  const encode = async (data) => {
    ink.putImageData(new ImageData(data, width, height), 0, 0);
    const bytes = new Uint8Array(await (await flat.convertToBlob({ type: "image/png" })).arrayBuffer());
    let text = "";
    for (let k = 0; k < bytes.length; k += 8192) text += String.fromCharCode(...bytes.subarray(k, k + 8192));
    return btoa(text);
  };
  const out = [];
  for (const view of views) {
    const { eye, yaw, pitch } = view;
    camera.position.set(eye[0], eye[1], eye[2]);
    camera.setTarget(
      new Vec3(eye[0] + Math.sin(yaw) * Math.cos(pitch), eye[1] + Math.sin(pitch), eye[2] + Math.cos(yaw) * Math.cos(pitch)),
    );
    g.cameraSys.yaw = camera.rotation.y;
    g.cameraSys.pitch = camera.rotation.x;
    g.mats.updateCamera(camera.position);
    for (let i = 0; i < 2; i++) await frame.drawn();
    const base = await grab();
    const restless = new Uint8Array(width * height);
    mark(base, await grab(), restless);
    const changed = new Uint8Array(width * height);
    for (const by of nudges) {
      camera.minZ = near * by;
      mark(base, await grab(), changed);
    }
    camera.minZ = near;
    const pixels = [];
    let control = 0;
    for (let i = 0; i < width * height; i++) {
      if (restless[i]) control++;
      else if (changed[i]) pixels.push(i);
    }
    const every = Math.max(1, Math.ceil(pixels.length / cast));
    const row = { ...view, fov: camera.fov, control, count: pixels.length, every, pixels: pixels.filter((_, k) => k % every === 0) };
    if (picture) {
      const marked = new Uint8ClampedArray(base);
      for (const i of pixels) marked.set([255, 0, 255], i * 4);
      row.pictures = [await encode(new Uint8ClampedArray(base)), await encode(marked)];
    }
    out.push(row);
  }
  return out;
}

/** Where the views stand and look: walkable ground, facing something built. */
function chooseViews(meta, eyes) {
  const random = seeded(seed);
  const wanted = (p) => p.kind !== "scatter" && (kinds ? kinds.includes(p.kind) : !NOT_A_SUBJECT.test(p.kind));
  const subjects = spot ? [{ x: spot[0], z: spot[1] }] : meta.pieces.filter(wanted);
  if (subjects.length === 0) return [];
  // Closer in when something was asked for by name: its rooms, and its own street.
  const [least, most] = spot || kinds ? [0, 30] : [5, 60];
  const views = [];
  for (let tries = 0; views.length < viewCount && tries < viewCount * 4000; tries++) {
    const k = Math.floor((random() * eyes.length) / 3) * 3;
    const eye = [eyes[k], eyes[k + 1], eyes[k + 2]];
    const close = subjects.filter((s) => {
      const d = Math.hypot(s.x - eye[0], s.z - eye[2]);
      return d >= least && d <= most;
    });
    if (close.length === 0) continue;
    const s = close[Math.floor(random() * close.length)];
    // Inside a thing its middle is no better a way to look than any other.
    const inside = Math.hypot(s.x - eye[0], s.z - eye[2]) < 6;
    const yaw = inside ? random() * Math.PI * 2 : Math.atan2(s.x - eye[0], s.z - eye[2]);
    views.push({ n: views.length, eye, yaw, pitch: inside ? -0.5 + random() * 0.8 : -0.17 + random() * 0.2 });
  }
  return views;
}

/** Everything the triangles say about each flickering pixel, gathered by case. */
function nameCases(id, meta, arrays, views) {
  const triangles = arrays.indices.length / 3;
  const colours = [];
  const known = new Map();
  const colourOf = new Uint16Array(triangles);
  const pieceOf = new Int32Array(triangles).fill(-1);
  const biasOf = new Int16Array(triangles);
  const clear = new Uint8Array(triangles);
  const skip = new Uint8Array(triangles);
  const albedo = new Map(meta.albedo.map(([hex, slot]) => [slot, hex]));
  const glow = new Map(meta.glow.map(([hex, slot]) => [slot, `glow ${hex}`]));
  let floor = null;
  for (const s of meta.surfaces) {
    const palette = /emissive/i.test(s.material) ? glow : albedo;
    if (!floor && /^cel-ground/.test(s.material) && s.pieces.length === 0) floor = [s.first, s.first + s.triangles];
    for (let t = s.first; t < s.first + s.triangles; t++) {
      const name = palette.get(arrays.slots[arrays.indices[t * 3]]) ?? s.material;
      if (!known.has(name)) known.set(name, colours.push(name) - 1);
      colourOf[t] = known.get(name);
      biasOf[t] = s.bias;
      // Glazing that is not backed: seen through, and it writes no depth.
      clear[t] = /^cel-glass/.test(s.material) && !/-on-/.test(s.material) ? 1 : 0;
      skip[t] = s.shadowOnly ? 1 : 0;
    }
    for (const [piece, first, count] of s.pieces) pieceOf.fill(piece, s.first + first, s.first + first + count);
  }
  const world = new TriangleWorld({ ...arrays, half: meta.half, clear, skip, floor });
  const kindOf = (t) => (pieceOf[t] < 0 ? "ground" : meta.pieces[pieceOf[t]].kind);
  const { N } = world;
  // A triangle in its placement's own frame, as the box round its corners: the
  // numbers its builder was written in.
  const ownFrame = (t) => {
    const piece = meta.pieces[pieceOf[t]];
    if (piece?.x === undefined) return {};
    const [c, s] = [Math.cos(piece.rotY), Math.sin(piece.rotY)];
    const corners = [0, 1, 2].map((k) => {
      const v = arrays.indices[t * 3 + k] * 3;
      const [x, z] = [arrays.positions[v] - piece.x, arrays.positions[v + 2] - piece.z];
      return [x * c - z * s, arrays.positions[v + 1] - piece.y, x * s + z * c];
    });
    const span = [0, 1, 2].map((k) => corners.map((q) => q[k]));
    return { params: piece.params, box: span.map((q) => [Math.min(...q), Math.max(...q)].map((v) => +v.toFixed(3))) };
  };
  // A pixel's neighbours, for one that is the ink's or the edge filter's answer to a fight beside it.
  const beside = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]];
  const cases = new Map();
  let kept = 0;
  let seen = 0;
  for (const view of views) {
    const [sp, cp, sy, cy] = [Math.sin(view.pitch), Math.cos(view.pitch), Math.sin(view.yaw), Math.cos(view.yaw)];
    const tall = Math.tan(view.fov / 2);
    const ray = (x, y) => {
      const r = (((x + 0.5) / WIDTH) * 2 - 1) * tall * (WIDTH / HEIGHT);
      const u = (1 - ((y + 0.5) / HEIGHT) * 2) * tall;
      const d = [sy * cp + cy * r - sy * sp * u, sp + cp * u, cy * cp - sy * r - cy * sp * u];
      const length = Math.hypot(...d);
      return d.map((q) => q / length);
    };
    let pressed = false;
    for (let x = 0; x <= WIDTH && !pressed; x += WIDTH / 8) {
      for (let y = 0; y <= HEIGHT && !pressed; y += HEIGHT / 4) {
        pressed = (world.facesAlong(view.eye, ray(x, y), 2)[0]?.distance ?? 9) < meta.radius;
      }
    }
    if (pressed) continue;
    kept++;
    let fought = 0;
    for (const pixel of view.pixels) {
      let fight = null;
      let front = null;
      for (const [dx, dy] of beside) {
        const all = world.facesAlong(view.eye, ray((pixel % WIDTH) + dx, Math.floor(pixel / WIDTH) + dy), meta.reach);
        front ??= all[0];
        const faces = all.filter((f) => !clear[f.t]);
        for (let k = 1; k < faces.length && !fight; k++) {
          const [a, b] = [faces[0], faces[k]];
          const along = N[a.t * 3] * N[b.t * 3] + N[a.t * 3 + 1] * N[b.t * 3 + 1] + N[a.t * 3 + 2] * N[b.t * 3 + 2];
          if (along < 0.98) continue;
          const gap = (b.distance - a.distance) * a.facing;
          // What one step of the depth buffer is worth out here, and how far
          // the two materials' own biases (`zOffsetUnits`) move them apart.
          const unit = (ULP / meta.near) * a.distance ** 2;
          const apart = Math.abs(gap + (biasOf[b.t] - biasOf[a.t]) * unit);
          if (apart < Math.max(6 * unit, biasOf[a.t] === biasOf[b.t] ? ONE_PLANE : 0)) fight = { a, b, gap };
        }
        if (fight) break;
      }
      let kind = "other";
      let what = front ? kindOf(front.t) : "nothing";
      if (fight) {
        const oneColour = colourOf[fight.a.t] === colourOf[fight.b.t];
        kind = oneColour ? "marks" : fight.gap < ONE_PLANE ? "tie" : "far";
        what = [...new Set([kindOf(fight.a.t), kindOf(fight.b.t)])].sort().join(" + ") +
          "  " + [...new Set([colours[colourOf[fight.a.t]], colours[colourOf[fight.b.t]]])].sort().join(" / ");
        if (!oneColour) fought += view.every;
      } else if (front && pixelIsAlone(world, view, front, ray, pixel)) {
        kind = "speckle";
        what += `  ${colours[colourOf[front.t]]}`;
      }
      const key = `${kind} ${what}`;
      let c = cases.get(key);
      if (!c) cases.set(key, (c = { map: id, kind, what, pixels: 0, views: new Map(), gap: Infinity, from: Infinity, to: 0, example: null }));
      c.pixels += view.every;
      c.views.set(view.n, (c.views.get(view.n) ?? 0) + view.every);
      const face = fight?.a ?? front;
      if (!face) continue;
      c.gap = Math.min(c.gap, fight?.gap ?? Infinity);
      c.to = Math.max(c.to, face.distance);
      if (face.distance < c.from) {
        c.from = face.distance;
        c.example = {
          at: face.at.map((q) => +q.toFixed(3)),
          normal: [0, 1, 2].map((k) => +N[face.t * 3 + k].toFixed(2)),
          faces: fight ? [fight.a.t, fight.b.t].map((t) => ({ colour: colours[colourOf[t]], ...ownFrame(t) })) : [],
        };
      }
    }
    if (fought >= 50) seen++;
  }
  const list = [...cases.values()].map((c) => {
    const [worst] = [...c.views].sort((p, q) => q[1] - p[1])[0];
    return { ...c, views: c.views.size, worst };
  });
  return { id, kept, dropped: views.length - kept, seen, control: views.reduce((n, v) => n + v.control, 0), cases: list };
}

/**
 * Whether the pixel is in the middle of ONE face, near enough for its own
 * shading to be noise: the same face five pixels off each way, inside 20 m.
 */
function pixelIsAlone(world, view, front, ray, pixel) {
  if (front.distance > 20) return false;
  const { N } = world;
  return [[5, 0], [-5, 0], [0, 5], [0, -5]].every(([dx, dy]) => {
    const f = world.facesAlong(view.eye, ray((pixel % WIDTH) + dx, Math.floor(pixel / WIDTH) + dy), 40)[0];
    if (!f) return false;
    const n = [0, 1, 2].map((k) => N[front.t * 3 + k]);
    const off = [0, 1, 2].reduce((s, k) => s + n[k] * (f.at[k] - front.at[k]), 0);
    return Math.abs(off) < 2e-3;
  });
}

/** One map in a browser of its own: built, swept, named, and its cases photographed. */
async function searchMap(url, post, id) {
  const browser = await launchClient();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
    page.on("pageerror", (e) => console.error(`  [${id}] ${e.message}`));
    await page.addInitScript(([k, v]) => window.localStorage.setItem(k, v), ["greywatch.map", id]);
    await page.addInitScript(keepGeometry);
    await installFrameAdapter(page);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean(window.__celshock), null, { timeout: 60_000 });
    await page.addStyleTag({ content: "#hud,#boot{display:none!important}" });
    await page.evaluate(holdDeploy);
    await page.evaluate(buildRound, DEPLOY_TIMEOUT_MS);
    const meta = await page.evaluate(handOver, [post.port, id]);
    const arrays = {
      positions: new Float32Array(post.take(id, "positions")),
      slots: new Uint16Array(post.take(id, "slots")),
      indices: new Uint32Array(post.take(id, "indices")),
    };
    const views = chooseViews(meta, new Float32Array(post.take(id, "eyes")));
    const ask = { width: WIDTH, height: HEIGHT, nudges: NUDGES, moved: MOVED, cast: CAST };
    const found = nameCases(id, meta, arrays, await page.evaluate(sweepViews, { ...ask, views, picture: false }));
    if (photoDir) {
      const printed = worth(found.cases);
      const wanted = new Set(printed.map((c) => c.worst));
      for (const shot of await page.evaluate(sweepViews, { ...ask, views: views.filter((v) => wanted.has(v.n)), picture: true })) {
        const name = join(photoDir, `${id}-${shot.n}`);
        writeFileSync(`${name}.png`, Buffer.from(shot.pictures[0], "base64"));
        writeFileSync(`${name}-marked.png`, Buffer.from(shot.pictures[1], "base64"));
      }
    }
    return found;
  } finally {
    await browser.close();
  }
}

/** The cases a report prints: worst first, and not the ones nothing was named for. */
const worth = (cases) => cases.filter((c) => c.kind !== "other").sort((p, q) => q.pixels - p.pixels).slice(0, top);

/** What the page posts its arrays to: a CDP reply this size is a string four times over. */
async function openPost() {
  const held = new Map();
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      held.set(req.url, Buffer.concat(chunks));
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    port: server.address().port,
    take(id, name) {
      const b = held.get(`/${id}/${name}`);
      held.delete(`/${id}/${name}`);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    },
    close: () => server.close(),
  };
}

for (const id of maps) {
  if (!MAPS.some((m) => m.id === id)) {
    console.error(`zfight: no map called "${id}" — ${MAPS.map((m) => m.id).join(", ")}`);
    process.exit(2);
  }
}
if (photoDir) mkdirSync(photoDir, { recursive: true });
const server = await startDevServer(root);
const post = await openPost();
const results = [];
let failed = false;
try {
  const queue = [...maps];
  await Promise.all(
    Array.from({ length: Math.min(jobs, maps.length) }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        try {
          const r = await searchMap(server.url, post, id);
          results.push(r);
          const of = (kind) => r.cases.filter((c) => c.kind === kind).reduce((n, c) => n + c.pixels, 0);
          console.log(
            `${id.padEnd(12)} ${r.kept} views (${r.dropped} too close to a wall), ${r.seen} with a fight to see | ` +
              ["tie", "far", "marks", "speckle", "other"].map((k) => `${k} ${of(k)}`).join("  ") +
              (r.control > 0 ? `  (${r.control} restless pixels dropped)` : ""),
          );
        } catch (e) {
          failed = true;
          console.error(`${id}: ${e.message}`);
        }
      }
    }),
  );
} finally {
  post.close();
  server.stop();
}
const all = results.flatMap((r) => r.cases);
console.log(`\n${"pixels".padStart(8)} views  from-to m   gap mm  case`);
for (const c of worth(all)) {
  const gap = Number.isFinite(c.gap) ? (c.gap * 1000).toFixed(1) : "-";
  console.log(
    `${String(c.pixels).padStart(8)} ${String(c.views).padStart(5)}  ${`${c.from.toFixed(0)}-${c.to.toFixed(0)}`.padStart(9)}  ${gap.padStart(6)}  ` +
      `${c.kind.padEnd(7)} ${c.map}: ${c.what}  at ${c.example?.at.map((v) => v.toFixed(2)).join(", ")} facing ${c.example?.normal.join(",")}  (view ${c.worst})`,
  );
  if (!kinds && !spot) continue;
  for (const f of c.example?.faces ?? []) {
    if (f.box) console.log(`${" ".repeat(33)}${f.colour}: ${f.box.map((q, k) => `${"xyz"[k]} ${q.join("..")}`).join("  ")}  ${JSON.stringify(f.params ?? {})}`);
  }
}
if (outFile) writeFileSync(outFile, JSON.stringify(results, null, 1));
process.exit(failed ? 1 : 0);
